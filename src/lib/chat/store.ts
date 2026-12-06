import 'server-only'
import { retrieveContext } from '@/lib/knowledge/retrieve'
import { createAdminClient } from '@/lib/supabase/admin'
import { parseBookingSettings } from '@/lib/booking/settings'
import { isValidTimeZone } from '@/lib/booking/time'
import { toolDenial } from '@/lib/assistant-config/entitlements'
import { resolveTier } from '@/lib/builder/plan'
import { externalBusy, scheduleSync } from '@/lib/gcal/service'
import type { ChatStore } from './core'

/**
 * Implementación del almacén sobre Supabase con service_role (solo servidor).
 * Como service_role omite RLS, el aislamiento entre negocios lo garantiza cada consulta
 * filtrando por el organization_id resuelto en el servidor.
 */
export function createSupabaseChatStore(): ChatStore {
  const admin = createAdminClient()

  return {
    async findOrg(slug) {
      const { data } = await admin
        .from('organizations')
        .select('id, name, description, business_type, phone, address, status')
        .eq('slug', slug)
        .maybeSingle()
      return data
    },

    async findPublicAssistant(orgId) {
      const { data } = await admin
        .from('assistants')
        .select('id, name, provider, model, system_instructions, temperature, welcome_message, quick_replies')
        .eq('organization_id', orgId)
        .eq('public_chat', true)
        .eq('status', 'active')
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle()
      return data
    },

    async findConversation(id, orgId, assistantId) {
      const { data } = await admin
        .from('conversations')
        .select('id, status, session_token_hash')
        .eq('id', id)
        .eq('organization_id', orgId)
        .eq('assistant_id', assistantId)
        .eq('channel', 'web')
        .maybeSingle()
      return data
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

    async createConversation({ orgId, assistantId, tokenHash }) {
      const { data, error } = await admin
        .from('conversations')
        .insert({
          organization_id: orgId,
          assistant_id: assistantId,
          channel: 'web',
          status: 'open',
          session_token_hash: tokenHash,
        })
        .select('id')
        .single()
      if (error || !data) {
        console.error('[chat] no se pudo crear la conversación:', error?.message)
        return null
      }
      return data.id
    },

    async insertMessage({ conversationId, orgId, sender, content, metadata }) {
      const { error } = await admin.from('messages').insert({
        conversation_id: conversationId,
        organization_id: orgId,
        sender_type: sender,
        content,
        ...(metadata ? { metadata: metadata as never } : {}),
      })
      if (error) console.error(`[chat] no se pudo guardar el mensaje (${sender}):`, error.message)
      return !error
    },

    async recentMessages(conversationId, orgId, limit) {
      const { data } = await admin
        .from('messages')
        .select('sender_type, content')
        .eq('conversation_id', conversationId)
        .eq('organization_id', orgId)
        .in('sender_type', ['user', 'assistant'])
        .order('created_at', { ascending: false })
        .limit(limit)
      return (data ?? []).slice().reverse()
    },

    async activeKnowledge(orgId, assistantId) {
      const { data } = await admin
        .from('knowledge_entries')
        .select('title, content, category')
        .eq('organization_id', orgId)
        .eq('status', 'active')
        // assistantId viene de la base de datos (UUID), es seguro dentro del filtro or()
        .or(`assistant_id.is.null,assistant_id.eq.${assistantId}`)
        .order('created_at', { ascending: true })
      return data ?? []
    },

    async retrieve(orgId, assistantId, question) {
      return retrieveContext(orgId, assistantId, question)
    },

    async bookingContext(orgId, now) {
      const { data: org } = await admin.from('organizations').select('booking_settings, timezone, google_calendar_id').eq('id', orgId).maybeSingle()
      const settings = parseBookingSettings(org?.booking_settings)
      if (!org || !settings?.enabled) return null
      // El plan manda: sin el nivel que incluye citas, la configuración se ignora
      const withTier = await admin.from('subscriptions').select('plans(name, tier)').eq('organization_id', orgId).maybeSingle()
      let plan = withTier.data?.plans as { name?: string | null; tier?: string | null } | null | undefined
      if (withTier.error) plan = (await admin.from('subscriptions').select('plans(name)').eq('organization_id', orgId).maybeSingle()).data?.plans as typeof plan
      if (toolDenial('agendar_cita', resolveTier(plan), { sensitiveBusiness: false, volatilePricing: false })) return null
      const timeZone = isValidTimeZone(org.timezone) ? org.timezone : 'America/El_Salvador'
      const { data: rows } = await admin
        .from('appointments')
        .select('start_at, end_at')
        .eq('organization_id', orgId)
        .in('status', ['pending', 'confirmed'])
        .gte('start_at', new Date(now.getTime() - 86_400_000).toISOString())
        .lte('start_at', new Date(now.getTime() + (settings.maxDaysAhead + 1) * 86_400_000).toISOString())
        .limit(2000)
      const busy = (rows ?? []).map((r) => {
        const start = new Date(r.start_at)
        return { start, end: r.end_at ? new Date(r.end_at) : new Date(start.getTime() + settings.slotMinutes * 60_000) }
      })
      // Lo que el dueño puso a mano en su Google Calendar también ocupa horario (si Google falla, se ignora)
      const outside = await externalBusy(org.google_calendar_id, now, new Date(now.getTime() + (settings.maxDaysAhead + 1) * 86_400_000))
      return { settings, timeZone, busy: [...busy, ...outside] }
    },

    async bookAppointment(p) {
      const { data, error } = await admin.rpc('vx_book_appointment', {
        p_org: p.orgId, p_conversation: p.conversationId, p_name: p.name, p_contact: p.contact, p_service: p.service,
        p_start: p.start.toISOString(), p_end: p.end.toISOString(), p_capacity: p.capacity, p_status: p.status,
      })
      const row = data?.[0]
      if (error || !row) throw new Error(error?.message ?? 'sin respuesta')
      if (row.result === 'booked' && row.appointment_id) scheduleSync(row.appointment_id)
      return { result: row.result as 'booked' | 'full' | 'duplicate', id: row.appointment_id }
    },

    async saveLead(p) {
      // El motivo lo fijó el asistente al transferir (si la columna aún no existe, queda 'otra')
      const { data: conv } = await admin
        .from('conversations')
        .select('handoff_reason')
        .eq('id', p.conversationId)
        .eq('organization_id', p.orgId)
        .maybeSingle()
      const { error } = await admin.from('leads').upsert(
        {
          organization_id: p.orgId,
          assistant_id: p.assistantId,
          conversation_id: p.conversationId,
          reason: conv?.handoff_reason ?? 'otra',
          name: p.name,
          phone: p.phone,
          email: p.email,
          note: p.note,
        },
        { onConflict: 'conversation_id' }
      )
      if (error) console.error('[chat] no se pudo guardar la solicitud:', error.message)
      return !error
    },

    async logUnanswered(p) {
      // Si la migración 012 aún no está aplicada, falla en silencio: el chat no depende de esto.
      const { error } = await admin.from('unanswered_questions').upsert(
        {
          organization_id: p.orgId,
          assistant_id: p.assistantId,
          conversation_id: p.conversationId,
          question: p.question.slice(0, 500),
          reason: p.reason,
        },
        { onConflict: 'conversation_id', ignoreDuplicates: true }
      )
      if (error) console.error('[chat] no se pudo registrar la pregunta sin respuesta:', error.message)
    },

    async markPending(conversationId, orgId, reason) {
      let { error } = await admin
        .from('conversations')
        .update({ status: 'pending', handoff_reason: reason })
        .eq('id', conversationId)
        .eq('organization_id', orgId)
      if (error) {
        // Si la migración 011 aún no está aplicada (no existe handoff_reason), al menos se marca como pendiente.
        ;({ error } = await admin
          .from('conversations')
          .update({ status: 'pending' })
          .eq('id', conversationId)
          .eq('organization_id', orgId))
      }
      if (error) console.error('[chat] no se pudo marcar la transferencia:', error.message)
    },
  }
}
