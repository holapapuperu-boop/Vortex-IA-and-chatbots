// Flujo de un mensaje entrante de cualquier canal. Sin dependencias de servidor: el acceso a datos, el envío y el modelo se
// inyectan (ver service.ts), igual que en el chat web, para poder probar las reglas con un almacén en memoria.
import { replyInConversation, UNAVAILABLE_MESSAGE, type ChatDeps, type PublicAssistant, type PublicOrg } from '../chat/core'
import { mediaTag } from '../ai/media'
import { MAX_MESSAGE_CHARS, MAX_USER_MESSAGES_PER_CONVERSATION } from '../chat/schema'
import { formatForWhatsApp } from './format'
import type { UnattendedEvent, UnattendedReason } from '../notify/event'
import type { InboundMessage, SendInput, SendResult } from './types'

export interface ChannelConnection {
  id: string
  organization_id: string
  /** null = el primer asistente activo del negocio */
  assistant_id: string | null
  status: string
}

export interface ChannelConversation {
  id: string
  bot_paused: boolean
}

/** Cuánto tiempo sigue siendo "la misma conversación": coincide con la ventana de 24 h de WhatsApp. */
export const CONVERSATION_WINDOW_MS = 24 * 60 * 60 * 1000

export interface ChannelStore {
  findConnection(provider: string, routeKey: string): Promise<ChannelConnection | null>
  findOrg(orgId: string): Promise<PublicOrg | null>
  findAssistant(orgId: string, assistantId: string | null): Promise<PublicAssistant | null>
  /** ¿Ya se procesó este mensaje? (los proveedores reintentan) */
  hasInbound(orgId: string, externalId: string): Promise<boolean>
  /** Conversación abierta de este cliente con actividad desde `sinceIso` */
  findRecentConversation(orgId: string, channel: string, contact: string, sinceIso: string): Promise<ChannelConversation | null>
  createConversation(p: { orgId: string; assistantId: string; channel: string; contact: string }): Promise<string | null>
  /** 'duplicate' si el id ya existía (la base lo garantiza con un índice único, aunque dos peticiones lleguen a la vez) */
  insertInbound(p: { conversationId: string; orgId: string; content: string; externalId: string; metadata?: Record<string, unknown> }): Promise<'saved' | 'duplicate' | 'error'>
  countUserMessages(conversationId: string, orgId: string): Promise<number>
  /**
   * Para retomar un turno: conversación del mensaje entrante ya guardado y, si existe, la primera respuesta del asistente
   * posterior (ya generada y guardada). Opcional: sin él, un reintento se trata como duplicado.
   */
  findTurnState?(orgId: string, externalId: string): Promise<{ conversationId: string; reply: string | null } | null>
  /** Anota en la conexión que llegó un mensaje y el resultado del último envío (para que el administrador vea si algo falla) */
  recordActivity(connectionId: string, p: { error: string | null }): Promise<void>
  /**
   * El asistente no pudo atender este mensaje: deja la conversación pendiente para una persona y decide, con reclamos atómicos
   * (un UPDATE ... WHERE ... que solo tiene éxito una vez), si hay que avisarle al cliente (una vez por conversación) y si hay que
   * avisarle al negocio (como máximo cada 30 minutos). Opcional: sin él no se avisa a nadie (el mensaje queda guardado igual).
   */
  claimUnattended?(p: { orgId: string; conversationId: string; reason: UnattendedReason; autoReply: boolean }): Promise<{ autoReplyText: string | null; notify: boolean }>
  /** Guarda lo que el asistente respondió con el estado de entrega */
  insertOutbound(p: { conversationId: string; orgId: string; content: string; externalId?: string; metadata?: Record<string, unknown> }): Promise<void>
}

export interface ChannelDeps {
  chat: ChatDeps
  channels: ChannelStore
  send(provider: string, input: SendInput): Promise<SendResult>
  /** Avisa al negocio (correo y push) de un mensaje sin atender. No espera ni lanza: el chat no puede depender de esto. */
  notifyUnattended?: (e: UnattendedEvent) => void
  now?: () => number
}

export type InboundOutcome =
  | 'replied'
  | 'duplicate'
  | 'unknown_line'
  | 'inactive'
  | 'paused'
  | 'outside_hours'
  | 'quota'
  | 'ai_error'
  | 'send_failed'
  | 'error'

export const MEDIA_REPLY = 'Por ahora solo puedo leer mensajes de texto. ¿Me escribes tu consulta, por favor?'
const MEDIA_PLACEHOLDER = '[El cliente envió un archivo, foto o nota de voz]'
/**
 * Tope de texto de un turno agrupado. Un turno de WhatsApp (Baileys) junta varios mensajes seguidos del cliente, así que
 * es mayor que el de un mensaje suelto (1000), que sigue siendo el tope de los demás canales.
 */
export const MAX_TURN_CHARS = 3000
const CHANNEL = 'whatsapp'

/**
 * Procesa UN mensaje entrante: lo guarda una sola vez, decide si el asistente debe contestar y, si corresponde, responde.
 * Nunca lanza: devuelve qué pasó (el webhook ya respondió al proveedor; esto corre después).
 */
export async function handleInbound(deps: ChannelDeps, msg: InboundMessage): Promise<{ outcome: InboundOutcome; detail?: string }> {
  const { channels: store, chat } = deps
  const now = deps.now?.() ?? Date.now()

  try {
    const conn = await store.findConnection(msg.provider, msg.routeKey)
    if (!conn) return { outcome: 'unknown_line', detail: `${msg.provider}:${msg.routeKey}` }
    if (conn.status !== 'active') return { outcome: 'inactive', detail: 'conexión en pausa' }

    const org = await store.findOrg(conn.organization_id)
    if (!org || org.status !== 'active') return { outcome: 'inactive', detail: 'negocio no activo' }
    const assistant = await store.findAssistant(org.id, conn.assistant_id)
    if (!assistant) return { outcome: 'inactive', detail: 'el negocio no tiene un asistente activo' }

    // Los proveedores reintentan: un mismo mensaje no se procesa dos veces (salvo que se retome a propósito, ver `resume`)
    const already = await store.hasInbound(org.id, msg.externalId)
    if (already && !msg.resume) return { outcome: 'duplicate' }
    const prior = already ? await store.findTurnState?.(org.id, msg.externalId) : null
    if (already && !prior) return { outcome: 'duplicate' }
    // Una misma respuesta por turno: reenviarla con la misma clave no la duplica en WhatsApp
    const replyKey = `reply:${msg.externalId}`

    const text = msg.text.trim().slice(0, msg.batched ? MAX_TURN_CHARS : MAX_MESSAGE_CHARS)
    const media = msg.media ?? []
    // Lo que queda en el historial: el texto y una marca por cada archivo (los archivos mismos no se guardan)
    const stored = [text, ...media.map((m) => mediaTag(m.type))].filter(Boolean).join('\n')
    const mediaMeta = media.length > 0 ? { media: media.map((m) => ({ type: m.type, mimeType: m.mimeType })) } : undefined

    // ---- Conversación: la misma si el cliente escribió en las últimas 24 h y no llegó al tope; si no, una nueva ----
    let conv = await store.findRecentConversation(org.id, CHANNEL, msg.from, new Date(now - CONVERSATION_WINDOW_MS).toISOString())
    if (prior) {
      // Retomando: la conversación es la del mensaje ya guardado (no se abre otra), y solo cuenta su pausa si es la misma
      if (conv?.id !== prior.conversationId) conv = null
    } else if (conv && (await store.countUserMessages(conv.id, org.id)) >= MAX_USER_MESSAGES_PER_CONVERSATION) conv = null
    let conversationId = prior?.conversationId ?? conv?.id
    if (!conversationId) {
      conversationId = (await store.createConversation({ orgId: org.id, assistantId: assistant.id, channel: CHANNEL, contact: msg.from })) ?? undefined
      if (!conversationId) return { outcome: 'error', detail: 'no se pudo crear la conversación' }
    }

    if (!prior) {
      const saved = await store.insertInbound({ conversationId, orgId: org.id, content: stored || MEDIA_PLACEHOLDER, externalId: msg.externalId, metadata: mediaMeta })
      if (saved === 'duplicate') return { outcome: 'duplicate' }
      if (saved === 'error') return { outcome: 'error', detail: 'no se pudo guardar el mensaje' }
    }

    // El mensaje no pudo atenderse: la conversación queda pendiente, se le avisa al cliente (solo fuera de horario, una vez) y se
    // avisa al negocio. Nunca lanza ni cambia el resultado del turno: es un aviso, no parte de la respuesta.
    const flagUnattended = async (reason: UnattendedReason, autoReply: boolean) => {
      try {
        const claim = await store.claimUnattended?.({ orgId: org.id, conversationId: conversationId!, reason, autoReply })
        if (!claim) return
        if (claim.autoReplyText) {
          const res = await deps.send(msg.provider, { routeKey: msg.routeKey, to: msg.from, text: claim.autoReplyText, idempotencyKey: `autoreply:${msg.externalId}` })
          await store.insertOutbound({ conversationId: conversationId!, orgId: org.id, content: claim.autoReplyText, externalId: res.externalId, metadata: { canned: reason, auto_reply: true, delivered: res.ok, ...(res.error ? { delivery_error: res.error } : {}) } })
          await store.recordActivity(conn.id, { error: res.ok ? null : res.error ?? 'No se pudo enviar' })
        }
        if (claim.notify) deps.notifyUnattended?.({ orgId: org.id, conversationId: conversationId!, reason, customerText: text || null, contact: (msg.phone === undefined ? msg.from : msg.phone) ?? msg.profileName ?? null })
      } catch (err) {
        console.error('[canales] no se pudo marcar el mensaje como sin atender:', err instanceof Error ? err.message : err)
      }
    }

    // Fuera del horario de atención el mensaje queda guardado para que una persona lo vea, pero el asistente no contesta
    if (msg.outsideHours) {
      await store.recordActivity(conn.id, { error: null })
      await flagUnattended('outside_hours', true)
      return { outcome: 'outside_hours' }
    }

    // Una persona tomó la conversación: el mensaje queda guardado para ella y el asistente no contesta
    if (conv?.bot_paused) {
      await store.recordActivity(conn.id, { error: null })
      return { outcome: 'paused' }
    }

    // Retomando un turno cuya respuesta ya estaba generada y guardada: solo falta entregarla (con la misma clave, sin duplicar)
    if (prior?.reply) {
      const res = await deps.send(msg.provider, { routeKey: msg.routeKey, to: msg.from, text: formatForWhatsApp(prior.reply), idempotencyKey: replyKey })
      await store.recordActivity(conn.id, { error: res.ok ? null : res.error ?? 'No se pudo enviar' })
      return res.ok ? { outcome: 'replied' } : { outcome: 'send_failed', detail: res.error }
    }

    const reply = async (body: string, metadata?: Record<string, unknown>) => {
      const res = await deps.send(msg.provider, { routeKey: msg.routeKey, to: msg.from, text: body, idempotencyKey: replyKey })
      await store.insertOutbound({ conversationId: conversationId!, orgId: org.id, content: body, externalId: res.externalId, metadata: { ...metadata, delivered: res.ok, ...(res.error ? { delivery_error: res.error } : {}) } })
      await store.recordActivity(conn.id, { error: res.ok ? null : res.error ?? 'No se pudo enviar' })
      return res
    }

    // Sin texto ni archivos que el canal sepa leer (foto o audio por un canal sin soporte): respuesta fija, sin gastar IA ni cuota
    if (!text && media.length === 0) {
      const res = await reply(MEDIA_REPLY, { canned: 'media' })
      return res.ok ? { outcome: 'replied' } : { outcome: 'send_failed', detail: res.error }
    }

    // Cuota del plan (mismo control que el chat web). Al cliente se le avisa con un mensaje neutro, nunca con datos de facturación.
    if (!(await chat.quota(org.id)).allowed) {
      const res = await reply(`${UNAVAILABLE_MESSAGE}${org.phone ? ` Puedes llamar al ${org.phone}.` : ''}`, { canned: 'quota' })
      await flagUnattended('quota', false)
      return res.ok ? { outcome: 'quota' } : { outcome: 'send_failed', detail: res.error }
    }

    const out = await replyInConversation(chat, {
      org,
      assistant,
      conversationId,
      // Con una nota de voz o una imagen sin texto, la "pregunta" para la búsqueda y el historial es la marca del archivo
      message: stored,
      // Si el canal no conoce el teléfono (`phone: null`) no se inventa uno a partir de la dirección
      knownContact: { name: msg.profileName, phone: msg.phone === undefined ? msg.from : msg.phone },
      media: media.length > 0 ? media : undefined,
    })
    if (!out.ok) {
      const res = await reply(out.result.body.error, { canned: 'ai_error' })
      await flagUnattended('ai_error', false)
      return { outcome: res.ok ? 'ai_error' : 'send_failed', detail: res.ok ? undefined : res.error }
    }

    // replyInConversation ya guardó la respuesta del asistente en el historial; aquí solo se entrega y se anota el resultado
    const res = await deps.send(msg.provider, { routeKey: msg.routeKey, to: msg.from, text: formatForWhatsApp(out.reply.text), idempotencyKey: replyKey })
    await store.recordActivity(conn.id, { error: res.ok ? null : res.error ?? 'No se pudo enviar' })
    return res.ok ? { outcome: 'replied' } : { outcome: 'send_failed', detail: res.error }
  } catch (err) {
    return { outcome: 'error', detail: err instanceof Error ? err.message : String(err) }
  }
}
