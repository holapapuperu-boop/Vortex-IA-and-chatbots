// Flujo del chat público. Sin dependencias de servidor: el acceso a datos, la cuota y el modelo
// se inyectan (ver service.ts y store.ts), lo que permite probar las reglas de seguridad en tests.
import type { GenerateInput, GenerateOutput } from '../ai/engine'
import type { HandoffContact, HandoffReason, RetrievedContext } from '../ai/prompt'
import type { NotifyEvent } from '../notify/event'
import { verifyContact } from './contact'
import type { BookingSettings } from '../booking/settings'
import { bookingPrompt } from '../booking/prompt'
import { extractBooking } from '../booking/marker'
import { nextFreeSlots, validateBooking, type Busy } from '../booking/slots'
import { bookedText, formatSlot, MISSING_DATA_TEXT, unavailableText } from '../booking/format'
import type { ChatMessage, MediaPart } from '../ai/types'
import {
  HISTORY_WINDOW,
  MAX_USER_MESSAGES_PER_CONVERSATION,
  type ChatErrorBody,
  type ChatSuccessBody,
  type LeadSuccessBody,
} from './schema'
import { generateSessionToken, hashSessionToken, verifySessionToken } from './session'

export interface PublicOrg {
  id: string
  name: string
  description: string | null
  business_type: string | null
  phone: string | null
  address: string | null
  status: string
}

export interface PublicAssistant {
  id: string
  name: string
  provider: string
  model: string
  system_instructions: string | null
  temperature: number
  /** Saludo propio del negocio (admite {asistente} y {negocio}); null = saludo genérico */
  welcome_message: string | null
  /** Atajos de preguntas propios del negocio; vacío = atajos genéricos */
  quick_replies: string[]
}

/** Citas activas del negocio (el almacén ya verificó que estén encendidas Y que el plan las incluya). */
export interface BookingContext {
  settings: BookingSettings
  timeZone: string
  /** Citas pendientes/confirmadas desde hoy (para calcular horarios ocupados) */
  busy: Busy[]
}

export interface StoredConversation {
  id: string
  status: string
  session_token_hash: string | null
}

/**
 * Acceso a datos. Cada método recibe el organization_id que el SERVIDOR resolvió desde el slug;
 * ninguno acepta un identificador de negocio proveniente del navegador.
 */
export interface ChatStore {
  findOrg(slug: string): Promise<PublicOrg | null>
  findPublicAssistant(orgId: string): Promise<PublicAssistant | null>
  findConversation(id: string, orgId: string, assistantId: string): Promise<StoredConversation | null>
  countUserMessages(conversationId: string, orgId: string): Promise<number>
  createConversation(p: { orgId: string; assistantId: string; tokenHash: string }): Promise<string | null>
  insertMessage(p: {
    conversationId: string
    orgId: string
    sender: 'user' | 'assistant'
    content: string
    metadata?: Record<string, unknown>
  }): Promise<boolean>
  /** Mensajes más recientes en orden cronológico (el más antiguo primero). */
  recentMessages(conversationId: string, orgId: string, limit: number): Promise<{ sender_type: string; content: string }[]>
  activeKnowledge(
    orgId: string,
    assistantId: string
  ): Promise<{ title: string; content: string; category: string | null }[]>
  markPending(conversationId: string, orgId: string, reason: HandoffReason): Promise<void>
  /**
   * Catálogo y fragmentos de documentos relevantes a la pregunta (búsqueda). Opcional: si no existe o
   * falla (por ejemplo, la migración aún no se aplicó) el chat sigue funcionando solo con el conocimiento.
   */
  /** Guarda (o actualiza) la solicitud de contacto de una conversación. */
  saveLead(p: {
    orgId: string
    assistantId: string
    conversationId: string
    name: string
    phone: string | null
    email: string | null
    note: string | null
  }): Promise<boolean>
  retrieve?(orgId: string, assistantId: string, question: string): Promise<RetrievedContext | null>
  /** Configuración de citas, o null si el negocio no las tiene activas / su plan no las incluye. Opcional. */
  bookingContext?(orgId: string, now: Date): Promise<BookingContext | null>
  /** Reserva sin dobles reservas (la base la hace de una sola vez). Opcional. */
  bookAppointment?(p: {
    orgId: string
    conversationId: string
    name: string | null
    contact: string | null
    service: string | null
    start: Date
    end: Date
    capacity: number
    status: 'pending' | 'confirmed'
  }): Promise<{ result: 'booked' | 'full' | 'duplicate'; id: string | null }>
  /** Registra la pregunta que el asistente no supo contestar (para que VORTEX agregue la información). Opcional. */
  logUnanswered?(p: {
    orgId: string
    assistantId: string
    conversationId: string
    question: string
    reason: 'consulta' | 'otra'
  }): Promise<void>
}

export interface ChatDeps {
  store: ChatStore
  quota(orgId: string): Promise<{ allowed: boolean }>
  generate(input: GenerateInput): Promise<GenerateOutput>
  recordUsage(p: {
    organizationId: string
    assistantId: string
    provider: string
    model: string
    inputTokens: number
    outputTokens: number
    usageType: 'chat'
  }): Promise<void>
  describeError(err: unknown, audience: 'client' | 'admin'): string
  /**
   * Avisa al negocio que un cliente necesita a una persona. Opcional y de "disparar y olvidar":
   * si falla o tarda, el chat no se entera (ver notify/service.ts).
   */
  notify?(event: NotifyEvent): void
  /** Reloj inyectable (tests); por defecto la hora real */
  now?: () => Date
}

export type ChatResult =
  | { ok: true; status: 200; body: ChatSuccessBody }
  | { ok: false; status: number; body: ChatErrorBody }

const fail = (status: number, body: ChatErrorBody): ChatResult => ({ ok: false, status, body })

export const UNAVAILABLE_MESSAGE =
  'El asistente no está disponible en este momento. Puedes intentar más tarde o contactar directamente al negocio.'

/**
 * Resuelve el negocio y su asistente público a partir del slug.
 * Solo se expone un asistente con public_chat = true y activo, de una organización activa.
 */
export async function resolvePublicAssistant(store: ChatStore, slug: string) {
  const org = await store.findOrg(slug)
  if (!org || org.status !== 'active') return null
  const assistant = await store.findPublicAssistant(org.id)
  if (!assistant) return null
  return { org, assistant }
}

/**
 * Texto con el que se busca en el catálogo y los documentos: las últimas dos cosas que dijo el cliente
 * y el inicio de la última respuesta del asistente (para entender "¿y cuánto cuesta?" o "el segundo").
 */
export function buildSearchQuery(recent: { sender_type: string; content: string }[]): string {
  const userTexts = recent.filter((m) => m.sender_type !== 'assistant').slice(-2).map((m) => m.content)
  const lastAssistant = recent.filter((m) => m.sender_type === 'assistant').slice(-1)[0]?.content ?? ''
  return [...userTexts, lastAssistant.slice(0, 200)].join(' ').trim()
}

export async function runPublicChat(
  deps: ChatDeps,
  input: { slug: string; message: string; conversationId?: string; sessionToken?: string }
): Promise<ChatResult> {
  const { store } = deps

  const found = await resolvePublicAssistant(store, input.slug)
  if (!found) return fail(404, { error: 'Este asistente no existe o no está disponible.', code: 'not_found' })
  const { org, assistant } = found

  // Cuota del plan: mismo control que el resto de la plataforma. Al cliente final no se le
  // muestran detalles de facturación del negocio.
  const quota = await deps.quota(org.id)
  if (!quota.allowed) {
    return fail(503, { error: UNAVAILABLE_MESSAGE, code: 'unavailable', contactPhone: org.phone })
  }

  // ---- Conversación: continuar una existente (con token secreto) o crear una nueva ----
  let conversationId: string
  let newToken: string | undefined

  if (input.conversationId && input.sessionToken) {
    const conv = await store.findConversation(input.conversationId, org.id, assistant.id)

    // Misma respuesta si no existe, es de otro negocio, está cerrada o el token no coincide:
    // no se revela cuál de los casos fue. Una conversación cerrada ya no admite mensajes.
    if (!conv || conv.status === 'closed' || !verifySessionToken(input.sessionToken, conv.session_token_hash)) {
      return fail(403, { error: 'Tu sesión expiró. Inicia una nueva conversación.', code: 'invalid_session' })
    }
    conversationId = conv.id

    if ((await store.countUserMessages(conversationId, org.id)) >= MAX_USER_MESSAGES_PER_CONVERSATION) {
      return fail(429, {
        error: 'Esta conversación alcanzó su límite de mensajes. Inicia una nueva o contacta al negocio.',
        code: 'conversation_limit',
        contactPhone: org.phone,
      })
    }
  } else {
    newToken = generateSessionToken()
    const created = await store.createConversation({
      orgId: org.id,
      assistantId: assistant.id,
      tokenHash: hashSessionToken(newToken),
    })
    if (!created) {
      return fail(500, { error: 'No se pudo iniciar la conversación. Intenta de nuevo.', code: 'server_error' })
    }
    conversationId = created
  }

  // ---- Guardar el mensaje del cliente ----
  const saved = await store.insertMessage({
    conversationId,
    orgId: org.id,
    sender: 'user',
    content: input.message,
  })
  if (!saved) {
    return fail(500, { error: 'No se pudo enviar tu mensaje. Intenta de nuevo.', code: 'server_error' })
  }

  const out = await replyInConversation(deps, { org, assistant, conversationId, message: input.message })
  if (!out.ok) return out.result
  const { reply, leadSaved } = out

  return {
    ok: true,
    status: 200,
    body: {
      reply: reply.text,
      handoff: reply.handoff,
      conversationId,
      ...(newToken ? { sessionToken: newToken } : {}),
      ...(reply.handoff ? { contactPhone: org.phone, leadSaved } : {}),
    },
  }
}

export type ReplyOutcome =
  | { ok: true; reply: GenerateOutput; leadSaved: boolean }
  | { ok: false; result: Extract<ChatResult, { ok: false }> }

/**
 * Lo que sigue después de guardar el mensaje del cliente: arma el contexto, genera la respuesta, la registra,
 * anota el consumo y, si el asistente transfirió, guarda la solicitud y avisa al negocio.
 * Lo comparten TODOS los canales (chat web, WhatsApp...): así el asistente se comporta igual en cualquiera.
 *
 * `knownContact`: datos que el canal ya conoce del cliente (en WhatsApp, su número). Si el cliente no dejó
 * teléfono ni correo en la conversación, la solicitud se guarda con ese número en vez de pedírselo.
 */
export async function replyInConversation(
  deps: ChatDeps,
  p: {
    org: PublicOrg
    assistant: PublicAssistant
    conversationId: string
    message: string
    knownContact?: { name: string | null; phone: string | null }
    /** Notas de voz / imágenes del último mensaje del cliente (canales que las soportan) */
    media?: MediaPart[]
  }
): Promise<ReplyOutcome> {
  const { store } = deps
  const { org, assistant, conversationId } = p
  const input = { message: p.message }

  // ---- Contexto: el historial sale de la base de datos, nunca del navegador ----
  const [recent, knowledge] = await Promise.all([
    store.recentMessages(conversationId, org.id, HISTORY_WINDOW),
    store.activeKnowledge(org.id, assistant.id),
  ])
  const history: ChatMessage[] = recent.map((m) => ({
    role: m.sender_type === 'assistant' ? 'assistant' : 'user',
    content: m.content,
  }))

  // ---- Búsqueda en catálogo y documentos (con las últimas preguntas del cliente, para entender "¿y los sábados?") ----
  const question = buildSearchQuery(recent)
  let retrieved: RetrievedContext | undefined
  try {
    retrieved = (await store.retrieve?.(org.id, assistant.id, question)) ?? undefined
  } catch (err) {
    console.error('[chat] la búsqueda en catálogo/documentos falló; se responde sin ella:', err instanceof Error ? err.message : err)
  }

  // ---- Citas (solo si el negocio las activó y su plan las incluye) ----
  const now = (deps.now ?? (() => new Date()))()
  let booking: BookingContext | null = null
  try {
    booking = (await store.bookingContext?.(org.id, now)) ?? null
  } catch (err) {
    console.error('[chat] no se pudo leer la configuración de citas; se responde sin citas:', err instanceof Error ? err.message : err)
  }

  // ---- Generar la respuesta ----
  let reply: GenerateOutput
  try {
    reply = await deps.generate({
      organization: org, assistant, knowledge, retrieved, history, media: p.media,
      ...(booking ? { bookingPrompt: bookingPrompt(booking.settings, booking.timeZone, now) } : {}),
    })
  } catch (err) {
    console.error('[chat] el proveedor de IA falló:', deps.describeError(err, 'admin'))
    return { ok: false, result: fail(502, { error: deps.describeError(err, 'client'), code: 'ai_error', contactPhone: org.phone }) as Extract<ChatResult, { ok: false }> }
  }

  // ---- Cita: el marcador SIEMPRE se quita; solo se reserva si las citas están activas. El texto del resultado lo escribe el servidor ----
  const extracted = extractBooking(reply.text)
  if (extracted.hadMarker || booking) {
    reply = { ...reply, text: extracted.text }
    if (booking && extracted.hadMarker) {
      const line = await bookFromRequest(deps, { org, conversationId, booking, request: extracted.request, now, knownContact: p.knownContact })
      reply = { ...reply, text: [reply.text, line].filter(Boolean).join('\n\n') }
    }
  }

  // ---- Registrar respuesta, consumo y estado de la conversación ----
  const stored = await store.insertMessage({
    conversationId,
    orgId: org.id,
    sender: 'assistant',
    content: reply.text,
    metadata: { provider: reply.provider, model: reply.model, handoff: reply.handoff },
  })
  // Si falla, el cliente igual recibe su respuesta; solo queda sin registrar en el historial.
  if (!stored) console.error('[chat] no se pudo guardar la respuesta del asistente')

  await deps.recordUsage({
    organizationId: org.id,
    assistantId: assistant.id,
    provider: reply.provider,
    model: reply.model,
    inputTokens: reply.inputTokens,
    outputTokens: reply.outputTokens,
    usageType: 'chat',
  })

  let leadSaved = false
  if (reply.handoff) {
    await store.markPending(conversationId, org.id, reply.handoffReason ?? 'otra')
    // Si transfirió por falta de información ("consulta"/"otra"), se anota la pregunta para mejorar el asistente
    const why = reply.handoffReason ?? 'otra'
    if (store.logUnanswered && (why === 'consulta' || why === 'otra')) {
      try {
        await store.logUnanswered({ orgId: org.id, assistantId: assistant.id, conversationId, question: input.message, reason: why })
      } catch (err) {
        console.error('[chat] no se pudo registrar la pregunta sin respuesta:', err instanceof Error ? err.message : err)
      }
    }
    // Si el cliente ya dio su teléfono o correo en la conversación, la solicitud se guarda sola (sin formulario).
    // Solo se aceptan datos que el cliente escribió él mismo: lo que el modelo copie se verifica.
    const customerTexts = recent.filter((m) => m.sender_type !== 'assistant').map((m) => m.content).concat(input.message)
    let contact = verifyContact(reply.handoffContact ?? {}, customerTexts)
    if (!contact.phone && !contact.email && p.knownContact?.phone) {
      contact = { name: contact.name ?? p.knownContact.name, phone: p.knownContact.phone, email: null }
    }
    if (contact.phone || contact.email) {
      try {
        leadSaved = await store.saveLead({
          orgId: org.id,
          assistantId: assistant.id,
          conversationId,
          name: contact.name ?? 'Sin nombre',
          phone: contact.phone,
          email: contact.email,
          note: customerTexts.slice(-2).join(' | ').slice(0, 500) || null,
        })
      } catch (err) {
        console.error('[chat] no se pudo guardar la solicitud automática:', err instanceof Error ? err.message : err)
      }
    }
    // Aviso al negocio (después de guardar todo, para que el aviso lleve los datos de contacto si ya los dio)
    safeNotify(deps.notify, {
      kind: 'handoff',
      orgId: org.id,
      conversationId,
      reason: reply.handoffReason ?? 'otra',
      contact: leadSaved ? { name: contact.name, phone: contact.phone, email: contact.email } : null,
    })
  }

  return { ok: true, reply, leadSaved }
}


async function bookFromRequest(
  deps: ChatDeps,
  a: {
    org: PublicOrg
    conversationId: string
    booking: BookingContext
    request: ReturnType<typeof extractBooking>['request']
    now: Date
    knownContact?: { name: string | null; phone: string | null }
  }
): Promise<string> {
  const { booking: b, request: r } = a
  if (!r) return MISSING_DATA_TEXT
  const v = validateBooking(b.settings, b.timeZone, b.busy, a.now, r.date, r.time)
  if (!v.ok) return unavailableText(v.reason, v.alternatives, b.timeZone)
  if (!deps.store.bookAppointment) return MISSING_DATA_TEXT
  const name = r.name ?? a.knownContact?.name ?? null
  const contact = r.phone ?? a.knownContact?.phone ?? null
  try {
    const out = await deps.store.bookAppointment({
      orgId: a.org.id, conversationId: a.conversationId, name, contact, service: r.service,
      start: v.slot.start, end: v.slot.end, capacity: b.settings.capacity,
      status: b.settings.autoConfirm ? 'confirmed' : 'pending',
    })
    if (out.result === 'full') {
      const alt = nextFreeSlots(b.settings, b.timeZone, [...b.busy, { start: v.slot.start, end: v.slot.end }], a.now, r.date)
      return unavailableText('full', alt, b.timeZone)
    }
    if (out.result === 'booked') {
      safeNotify(deps.notify, {
        kind: 'appointment', orgId: a.org.id, conversationId: a.conversationId, reason: null,
        contact: { name, phone: contact, email: null },
        appointment: { when: formatSlot(v.slot, b.timeZone), service: r.service, confirmed: b.settings.autoConfirm },
      })
    }
    return bookedText({ name, when: formatSlot(v.slot, b.timeZone), confirmed: b.settings.autoConfirm, business: a.org.name })
  } catch (err) {
    console.error('[chat] no se pudo reservar la cita:', err instanceof Error ? err.message : err)
    return 'No pude registrar la cita en este momento; una persona del negocio te ayudará a coordinarla.'
  }
}

/** Un aviso fallido NUNCA puede romper ni demorar el chat. */
function safeNotify(notify: ChatDeps['notify'], event: NotifyEvent) {
  if (!notify) return
  try {
    notify(event)
  } catch (err) {
    console.error('[chat] no se pudo programar el aviso al negocio:', err instanceof Error ? err.message : err)
  }
}

export type LeadResult =
  | { ok: true; status: 200; body: LeadSuccessBody }
  | { ok: false; status: number; body: ChatErrorBody }

/**
 * Guarda los datos de contacto del cliente para que una persona le dé seguimiento.
 * Solo funciona con la sesión secreta de la conversación y después de que el asistente pidió transferirla.
 * El negocio sale del slug (servidor); la solicitud queda ligada a la conversación verificada.
 */
export async function runLeadCapture(
  store: ChatStore,
  input: { slug: string; conversationId: string; sessionToken: string; name: string; phone?: string; email?: string; note?: string },
  notify?: ChatDeps['notify']
): Promise<LeadResult> {
  const lfail = (status: number, body: ChatErrorBody): LeadResult => ({ ok: false, status, body })

  const found = await resolvePublicAssistant(store, input.slug)
  if (!found) return lfail(404, { error: 'Este asistente no existe o no está disponible.', code: 'not_found' })
  const { org, assistant } = found

  const conv = await store.findConversation(input.conversationId, org.id, assistant.id)
  if (!conv || conv.status === 'closed' || !verifySessionToken(input.sessionToken, conv.session_token_hash)) {
    return lfail(403, { error: 'Tu sesión expiró. Inicia una nueva conversación.', code: 'invalid_session' })
  }
  if (conv.status !== 'pending') {
    return lfail(409, { error: 'Todavía no hace falta dejar tus datos.', code: 'no_handoff' })
  }

  // Si el cliente no escribió una nota, se usa lo último que pidió (para que la persona sepa de qué se trata)
  let note = input.note?.trim() || null
  if (!note) {
    const recent = await store.recentMessages(conv.id, org.id, 6)
    const asked = recent.filter((m) => m.sender_type !== 'assistant').slice(-2).map((m) => m.content).join(' | ')
    note = asked ? asked.slice(0, 500) : null
  }

  const saved = await store.saveLead({
    orgId: org.id,
    assistantId: assistant.id,
    conversationId: conv.id,
    name: input.name,
    phone: input.phone ?? null,
    email: input.email ?? null,
    note,
  })
  if (!saved) return lfail(500, { error: 'No se pudieron guardar tus datos. Intenta de nuevo.', code: 'server_error' })
  safeNotify(notify, {
    kind: 'lead',
    orgId: org.id,
    conversationId: conv.id,
    reason: null,
    contact: { name: input.name, phone: input.phone ?? null, email: input.email ?? null },
  })
  return { ok: true, status: 200, body: { saved: true } }
}
