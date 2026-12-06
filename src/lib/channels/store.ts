import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import type { ChannelStore } from './core'
import { afterHoursText, NOTIFY_MIN_INTERVAL_MS } from './after-hours'

/** Almacén de canales sobre Supabase (service_role: cada consulta filtra por el negocio resuelto en el servidor). */
export function createSupabaseChannelStore(): ChannelStore {
  const admin = createAdminClient()

  return {
    async findConnection(provider, routeKey) {
      const { data } = await admin
        .from('channel_connections')
        .select('id, organization_id, assistant_id, status')
        .eq('provider', provider)
        .eq('route_key', routeKey)
        .maybeSingle()
      return data
    },

    async findOrg(orgId) {
      const { data } = await admin
        .from('organizations')
        .select('id, name, description, business_type, phone, address, status')
        .eq('id', orgId)
        .maybeSingle()
      return data
    },

    async findAssistant(orgId, assistantId) {
      let q = admin
        .from('assistants')
        .select('id, name, provider, model, system_instructions, temperature, welcome_message, quick_replies')
        .eq('organization_id', orgId)
        .eq('status', 'active')
      if (assistantId) q = q.eq('id', assistantId)
      const { data } = await q.order('created_at', { ascending: true }).limit(1).maybeSingle()
      return data
    },

    async hasInbound(orgId, externalId) {
      const { data } = await admin.from('messages').select('id').eq('organization_id', orgId).eq('external_id', externalId).limit(1).maybeSingle()
      return !!data
    },

    async findTurnState(orgId, externalId) {
      const { data: inbound } = await admin
        .from('messages')
        .select('conversation_id, created_at')
        .eq('organization_id', orgId)
        .eq('external_id', externalId)
        .eq('sender_type', 'user')
        .limit(1)
        .maybeSingle()
      if (!inbound) return null
      const { data: reply } = await admin
        .from('messages')
        .select('content')
        .eq('organization_id', orgId)
        .eq('conversation_id', inbound.conversation_id)
        .eq('sender_type', 'assistant')
        .gte('created_at', inbound.created_at)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle()
      return { conversationId: inbound.conversation_id, reply: reply?.content ?? null }
    },

    async findRecentConversation(orgId, channel, contact, sinceIso) {
      const { data } = await admin
        .from('conversations')
        .select('id, bot_paused')
        .eq('organization_id', orgId)
        .eq('channel', channel)
        .eq('external_contact', contact)
        .neq('status', 'closed')
        .gte('updated_at', sinceIso)
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      return data
    },

    async createConversation({ orgId, assistantId, channel, contact }) {
      const { data, error } = await admin
        .from('conversations')
        .insert({ organization_id: orgId, assistant_id: assistantId, channel, external_contact: contact, status: 'open' })
        .select('id')
        .single()
      if (error || !data) {
        console.error('[canales] no se pudo crear la conversación:', error?.message)
        return null
      }
      return data.id
    },

    async insertInbound({ conversationId, orgId, content, externalId, metadata }) {
      const { error } = await admin.from('messages').insert({
        conversation_id: conversationId,
        organization_id: orgId,
        sender_type: 'user',
        content,
        external_id: externalId,
        ...(metadata ? { metadata: metadata as never } : {}),
      })
      if (error) {
        // 23505 = índice único: el mensaje ya se había guardado (reintento del proveedor)
        if (error.code === '23505') return 'duplicate'
        console.error('[canales] no se pudo guardar el mensaje entrante:', error.message)
        return 'error'
      }
      // La conversación sube en la lista y renueva su ventana de 24 h
      await admin.from('conversations').update({ updated_at: new Date().toISOString() }).eq('id', conversationId).eq('organization_id', orgId)
      return 'saved'
    },

    async countUserMessages(conversationId, orgId) {
      const { count } = await admin
        .from('messages')
        .select('*', { count: 'exact', head: true })
        .eq('conversation_id', conversationId)
        .eq('organization_id', orgId)
        .eq('sender_type', 'user')
      return count ?? 0
    },

    async recordActivity(connectionId, { error }) {
      const { error: e } = await admin
        .from('channel_connections')
        .update({ last_inbound_at: new Date().toISOString(), last_error: error ? error.slice(0, 300) : null })
        .eq('id', connectionId)
      if (e) console.error('[canales] no se pudo anotar la actividad:', e.message)
    },

    async claimUnattended({ orgId, conversationId, reason, autoReply }) {
      // Sin la migración 021 estas consultas fallan: se registra y no se avisa a nadie (el mensaje ya quedó guardado)
      const { data: org, error: orgErr } = await admin.from('organizations').select('notify_leads, after_hours_reply_enabled, after_hours_reply').eq('id', orgId).maybeSingle()
      if (orgErr || !org) {
        console.error('[canales] no se pudieron leer los ajustes de avisos; ¿falta la migración 021?', orgErr?.message)
        return { autoReplyText: null, notify: false }
      }
      const now = new Date()
      const nowIso = now.toISOString()
      // La conversación queda pendiente: se ve marcada en el panel hasta que una persona responda
      const { error: markErr } = await admin
        .from('conversations')
        .update({ unattended_at: nowIso, unattended_reason: reason, status: 'pending' })
        .eq('id', conversationId)
        .eq('organization_id', orgId)
      if (markErr) {
        console.error('[canales] no se pudo marcar la conversación como pendiente:', markErr.message)
        return { autoReplyText: null, notify: false }
      }

      // Una sola vez por conversación: el primero que cambia autoreply_at de NULL gana
      let autoReplyText: string | null = null
      if (autoReply && org.after_hours_reply_enabled) {
        const { data: won } = await admin.from('conversations').update({ autoreply_at: nowIso }).eq('id', conversationId).eq('organization_id', orgId).is('autoreply_at', null).select('id')
        if ((won?.length ?? 0) > 0) autoReplyText = afterHoursText(org.after_hours_reply)
      }

      // Como máximo un aviso al negocio cada 30 minutos por conversación
      let notify = false
      if (org.notify_leads) {
        const before = new Date(now.getTime() - NOTIFY_MIN_INTERVAL_MS).toISOString()
        const { data: won } = await admin
          .from('conversations')
          .update({ unattended_notified_at: nowIso })
          .eq('id', conversationId)
          .eq('organization_id', orgId)
          .or(`unattended_notified_at.is.null,unattended_notified_at.lt.${before}`)
          .select('id')
        notify = (won?.length ?? 0) > 0
      }
      return { autoReplyText, notify }
    },

    async insertOutbound({ conversationId, orgId, content, externalId, metadata }) {
      const { error } = await admin.from('messages').insert({
        conversation_id: conversationId,
        organization_id: orgId,
        sender_type: 'assistant',
        content,
        ...(externalId ? { external_id: externalId } : {}),
        ...(metadata ? { metadata: metadata as never } : {}),
      })
      if (error) console.error('[canales] no se pudo guardar la respuesta:', error.message)
    },
  }
}
