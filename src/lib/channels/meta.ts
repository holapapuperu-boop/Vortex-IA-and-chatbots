import { createHmac, timingSafeEqual } from 'node:crypto'
import { normalizePhone } from './address'
import type { ChannelAdapter, Env, InboundMessage, SendResult, WebhookRequest } from './types'

// Adaptador de la API oficial de WhatsApp (Meta Cloud API). Se deja listo para el día que el negocio tenga cuenta
// de WhatsApp Business verificada: se cambia `provider` de 'twilio' a 'meta' en la conexión y se apunta el webhook de Meta
// a /api/channels/meta/webhook. El asistente, la cuota y los avisos no cambian.

const GRAPH = (env: Env) => `https://graph.facebook.com/${env.META_GRAPH_VERSION?.trim() || 'v21.0'}`

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

interface MetaPayload {
  entry?: {
    changes?: {
      value?: {
        metadata?: { phone_number_id?: string }
        contacts?: { wa_id?: string; profile?: { name?: string } }[]
        messages?: { id?: string; from?: string; type?: string; text?: { body?: string } }[]
      }
    }[]
  }[]
}

export const metaAdapter: ChannelAdapter = {
  id: 'meta',
  label: 'Meta Cloud API (WhatsApp oficial)',
  requiredEnv: ['META_WA_ACCESS_TOKEN', 'META_WA_APP_SECRET', 'META_WA_VERIFY_TOKEN'],
  routeKeyHelp: 'El "Phone number ID" de WhatsApp en Meta (un número largo, NO el teléfono).',

  isConfigured: (env: Env) => !!env.META_WA_ACCESS_TOKEN?.trim() && !!env.META_WA_APP_SECRET?.trim() && !!env.META_WA_VERIFY_TOKEN?.trim(),

  handshake(req, env) {
    if (req.method !== 'GET') return null
    const expected = env.META_WA_VERIFY_TOKEN?.trim()
    const ok = req.query['hub.mode'] === 'subscribe' && !!expected && safeEqual(req.query['hub.verify_token'] ?? '', expected)
    return ok ? { status: 200, body: req.query['hub.challenge'] ?? '' } : { status: 403, body: 'forbidden' }
  },

  verifySignature(req, env) {
    const secret = env.META_WA_APP_SECRET?.trim()
    const given = req.headers['x-hub-signature-256']
    if (!secret || !given) return false
    return safeEqual(given, `sha256=${createHmac('sha256', secret).update(req.rawBody, 'utf8').digest('hex')}`)
  },

  parse(req: WebhookRequest): InboundMessage[] {
    let payload: MetaPayload
    try { payload = JSON.parse(req.rawBody) as MetaPayload } catch { return [] }
    const out: InboundMessage[] = []
    for (const entry of payload.entry ?? []) {
      for (const change of entry.changes ?? []) {
        const v = change.value
        const routeKey = v?.metadata?.phone_number_id
        if (!v || !routeKey) continue // avisos de estado y otros eventos no traen mensajes
        for (const m of v.messages ?? []) {
          const from = normalizePhone(m.from)
          if (!m.id || !from) continue
          const name = v.contacts?.find((c) => c.wa_id === m.from)?.profile?.name?.trim() || null
          out.push({ provider: 'meta', externalId: m.id, routeKey, from, text: m.type === 'text' ? (m.text?.body ?? '') : '', profileName: name })
        }
      }
    }
    return out
  },

  ack: () => ({ status: 200, contentType: 'text/plain; charset=utf-8', body: 'ok' }),

  async send(input, env, fetchImpl = fetch): Promise<SendResult> {
    const token = env.META_WA_ACCESS_TOKEN?.trim()
    if (!token) return { ok: false, error: 'Falta META_WA_ACCESS_TOKEN en Vercel.' }
    const to = normalizePhone(input.to)
    if (!to || !/^\d{5,25}$/.test(input.routeKey)) return { ok: false, error: 'Número o línea inválidos.' }
    try {
      const res = await fetchImpl(`${GRAPH(env)}/${input.routeKey}/messages`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ messaging_product: 'whatsapp', to: to.slice(1), type: 'text', text: { body: input.text, preview_url: false } }),
        signal: AbortSignal.timeout(10_000),
      })
      let j: { messages?: { id?: string }[]; error?: { message?: string; code?: number } } = {}
      try { j = (await res.json()) as typeof j } catch { /* sin cuerpo legible */ }
      if (res.ok) return { ok: true, externalId: j.messages?.[0]?.id }
      return { ok: false, error: `Meta respondió ${res.status}${j.error?.code ? ` (código ${j.error.code})` : ''}${j.error?.message ? `: ${j.error.message.replace(/\s+/g, ' ').slice(0, 160)}` : ''}` }
    } catch (err) {
      return { ok: false, error: err instanceof Error && err.name === 'TimeoutError' ? 'Meta tardó demasiado en responder.' : 'No se pudo conectar con Meta.' }
    }
  },
}
