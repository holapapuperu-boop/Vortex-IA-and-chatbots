import { createHash, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import { normalizePhone } from './address'
import type { ChannelAdapter, Env, InboundMessage, MediaPart, SendResult, StandardIncomingMessage, WebhookRequest, WhatsAppProvider } from './types'

// WhatsApp por QR con Baileys. El servidor de Baileys vive aparte (`baileys-server/`, en Railway/Render) y habla con esta
// app por dos canales HTTP independientes, siempre con `Authorization: Bearer <VORTEX_INTERNAL_SECRET>`:
//   servidor → app   POST /api/webhooks/whatsapp     "despertador": {turn_id, organization_id}. Los mensajes ya están en la cola
//                                                    persistente (whatsapp_inbox); la app reclama el turno, lo atiende y responde 200 al instante
//   app → servidor   POST {BAILEYS_SERVER_URL}/api/whatsapp/send   la respuesta (con clave de idempotencia); el servidor la envía
//                                                    con "escribiendo..." y retraso humano
// Los archivos de más de 2 MB no viajan por HTTP: la app los descarga de Supabase Storage (ver turns.ts).

/** Un archivo (base64) de hasta 10 MB originales pesa ~13,4 M de caracteres */
const MAX_ITEM_CHARS = 14_000_000

/** Dirección de WhatsApp de una persona: número (@s.whatsapp.net) o dirección interna (@lid). Nunca grupos ni listas. */
const JID = /^\d{5,20}(?::\d{1,3})?@(?:s\.whatsapp\.net|lid)$/
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/

const AUDIO_TYPES = new Set(['audio/ogg', 'audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/aac', 'audio/wav', 'audio/x-wav', 'audio/flac'])
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'])

/** "audio/ogg; codecs=opus" → "audio/ogg" (los modelos esperan el tipo sin parámetros). */
export const baseMime = (raw: string): string => raw.split(';')[0].trim().toLowerCase()

const fileItem = (kind: 'audio' | 'image', allowed: Set<string>) =>
  z
    .object({
      type: z.literal(kind),
      data: z.string().min(4).max(MAX_ITEM_CHARS).regex(BASE64),
      mimeType: z.string().max(100).refine((m) => allowed.has(baseMime(m)), 'formato no soportado'),
    })
    .strict()

const PayloadSchema = z
  .object({
    organization_id: z.string().uuid(),
    remote_jid: z.string().regex(JID),
    phone: z.string().max(30).nullable().optional(),
    push_name: z.string().max(120).nullable().optional(),
    message_id: z.string().min(1).max(100),
    message_ids: z.array(z.string().max(100)).max(100).optional(),
    timestamp: z.number().int().positive(),
    outside_hours: z.boolean().optional(),
    messages: z
      .array(
        z.discriminatedUnion('type', [
          z.object({ type: z.literal('text'), data: z.string().max(4_000) }).strict(),
          fileItem('audio', AUDIO_TYPES),
          fileItem('image', IMAGE_TYPES),
        ])
      )
      .min(1)
      .max(100),
  })
  .strict()

/** El cuerpo no tiene el formato esperado: el webhook responde 400. */
export class InvalidPayloadError extends Error {}

function safeEqual(a: string, b: string): boolean {
  const x = createHash('sha256').update(a).digest()
  const y = createHash('sha256').update(b).digest()
  return timingSafeEqual(x, y)
}

/** ¿El encabezado Authorization trae exactamente "Bearer <secreto>"? Comparación en tiempo constante. */
export function isInternalAuthorized(header: string | undefined, secret: string | undefined): boolean {
  const s = secret?.trim()
  if (!s || !header) return false
  return safeEqual(header, `Bearer ${s}`)
}

const baileysUrl = (env: Env): string | null => {
  const raw = env.BAILEYS_SERVER_URL?.trim().replace(/\/+$/, '')
  if (!raw) return null
  try {
    const u = new URL(raw)
    const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1'
    return u.protocol === 'https:' || (u.protocol === 'http:' && local) ? raw : null
  } catch {
    return null
  }
}

export const baileysConfigured = (env: Env): boolean => (env.VORTEX_INTERNAL_SECRET?.trim().length ?? 0) >= 32 && baileysUrl(env) !== null

export class BaileysProvider implements WhatsAppProvider {
  readonly id = 'baileys'

  constructor(
    private readonly env: Env = {},
    private readonly fetchImpl: typeof fetch = fetch
  ) {}

  async sendText(organizationId: string, to: string, text: string, idempotencyKey?: string): Promise<SendResult> {
    const base = baileysUrl(this.env)
    const secret = this.env.VORTEX_INTERNAL_SECRET?.trim()
    if (!base || !secret) return { ok: false, error: 'Faltan VORTEX_INTERNAL_SECRET / BAILEYS_SERVER_URL en Vercel.' }
    try {
      const res = await this.fetchImpl(`${base}/api/whatsapp/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secret}` },
        body: JSON.stringify({ organization_id: organizationId, remote_jid: to, text, ...(idempotencyKey ? { idempotency_key: idempotencyKey } : {}) }),
        signal: AbortSignal.timeout(10_000),
        cache: 'no-store',
      })
      // 202: el servidor la puso en cola; la espera "humana" y el envío ocurren allá
      if (res.ok) return { ok: true }
      if (res.status === 409) return { ok: false, error: 'El WhatsApp del negocio no está conectado. Conéctalo escaneando el QR en el panel.' }
      if (res.status === 401) return { ok: false, error: 'El servidor de Baileys rechazó el secreto: VORTEX_INTERNAL_SECRET no coincide con el de Vercel.' }
      return { ok: false, error: `El servidor de Baileys respondió ${res.status}.` }
    } catch (err) {
      return { ok: false, error: err instanceof Error && err.name === 'TimeoutError' ? 'El servidor de Baileys tardó demasiado en responder.' : 'No se pudo conectar con el servidor de Baileys (¿está encendido?).' }
    }
  }

  normalizeIncomingPayload(rawPayload: unknown): StandardIncomingMessage[] {
    const parsed = PayloadSchema.safeParse(rawPayload)
    if (!parsed.success) throw new InvalidPayloadError(parsed.error.issues[0]?.message ?? 'payload inválido')
    const p = parsed.data

    const text = p.messages.filter((m) => m.type === 'text').map((m) => m.data.trim()).filter(Boolean).join('\n')
    const media: MediaPart[] = p.messages
      .filter((m): m is Extract<(typeof p.messages)[number], { type: 'audio' | 'image' }> => m.type !== 'text')
      .map((m) => ({ type: m.type, mimeType: baseMime(m.mimeType), data: m.data }))

    return [
      {
        provider: 'baileys',
        externalId: p.message_id,
        routeKey: p.organization_id.toLowerCase(),
        from: p.remote_jid,
        // El teléfono solo se acepta si viene con formato de número; nunca se deduce de la dirección (puede ser interna)
        phone: normalizePhone(p.phone),
        text,
        batched: true,
        profileName: p.push_name?.trim() || null,
        ...(media.length > 0 ? { media } : {}),
        ...(p.outside_hours ? { outsideHours: true } : {}),
      },
    ]
  }
}

export const baileysAdapter: ChannelAdapter = {
  id: 'baileys',
  label: 'WhatsApp por QR (Baileys)',
  requiredEnv: ['VORTEX_INTERNAL_SECRET', 'BAILEYS_SERVER_URL'],
  routeKeyHelp: 'Sin datos que escribir: la línea es el propio negocio. Pulsa "Conectar" y escanea el QR con el WhatsApp del negocio.',

  isConfigured: baileysConfigured,

  verifySignature: (req: WebhookRequest, env: Env) => isInternalAuthorized(req.headers['authorization'], env.VORTEX_INTERNAL_SECRET),

  // Los mensajes de Baileys NO entran por el webhook genérico: llegan por la cola persistente (/api/webhooks/whatsapp)
  parse(_req: WebhookRequest): InboundMessage[] {
    throw new InvalidPayloadError('usa /api/webhooks/whatsapp')
  },

  ack: () => ({ status: 200, contentType: 'application/json; charset=utf-8', body: '{"ok":true}' }),

  send: (input, env, fetchImpl) => new BaileysProvider(env, fetchImpl).sendText(input.routeKey, input.to, input.text, input.idempotencyKey),
}
