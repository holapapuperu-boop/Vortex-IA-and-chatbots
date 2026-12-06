import { createHmac, timingSafeEqual } from 'node:crypto'
import { normalizePhone } from './address'
import type { ChannelAdapter, Env, InboundMessage, SendResult, WebhookRequest } from './types'

// Adaptador de Twilio (WhatsApp). Twilio llama al webhook con un formulario (application/x-www-form-urlencoded)
// y espera TwiML como respuesta; los mensajes salientes se mandan con su API REST (sin SDK: una llamada HTTP).

const TWIML_EMPTY = '<?xml version="1.0" encoding="UTF-8"?><Response></Response>'

/**
 * Firma de Twilio: HMAC-SHA1 con el Auth Token, sobre la URL exacta + los parámetros del formulario ordenados por nombre
 * (nombre y valor pegados), en base64. Es el esquema que documenta Twilio para webhooks de formulario.
 */
export function twilioSignature(authToken: string, url: string, params: URLSearchParams): string {
  const entries = [...params.entries()].sort(([a, av], [b, bv]) => (a < b ? -1 : a > b ? 1 : av < bv ? -1 : av > bv ? 1 : 0))
  const data = url + entries.map(([k, v]) => k + v).join('')
  return createHmac('sha1', authToken).update(data, 'utf8').digest('base64')
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

export const twilioAdapter: ChannelAdapter = {
  id: 'twilio',
  label: 'Twilio (WhatsApp)',
  requiredEnv: ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN'],
  routeKeyHelp: 'Número de WhatsApp del negocio en Twilio, con el signo +. En el sandbox es +14155238886.',

  isConfigured: (env: Env) => !!env.TWILIO_ACCOUNT_SID?.trim() && !!env.TWILIO_AUTH_TOKEN?.trim(),

  verifySignature(req: WebhookRequest, env: Env) {
    const token = env.TWILIO_AUTH_TOKEN?.trim()
    const given = req.headers['x-twilio-signature']
    if (!token || !given) return false
    return safeEqual(given, twilioSignature(token, req.url, new URLSearchParams(req.rawBody)))
  },

  parse(req: WebhookRequest): InboundMessage[] {
    const p = new URLSearchParams(req.rawBody)
    const id = p.get('MessageSid') ?? p.get('SmsMessageSid')
    const from = normalizePhone(p.get('From'))
    const to = normalizePhone(p.get('To'))
    // Solo WhatsApp: si el mismo webhook recibiera SMS, no se procesa
    if (!id || !from || !to || !(p.get('From') ?? '').toLowerCase().startsWith('whatsapp:')) return []
    return [
      {
        provider: 'twilio',
        externalId: id,
        routeKey: to,
        from,
        text: p.get('Body') ?? '',
        profileName: p.get('ProfileName')?.trim() || null,
      },
    ]
  },

  ack: () => ({ status: 200, contentType: 'text/xml; charset=utf-8', body: TWIML_EMPTY }),

  async send(input, env, fetchImpl = fetch): Promise<SendResult> {
    const sid = env.TWILIO_ACCOUNT_SID?.trim()
    const token = env.TWILIO_AUTH_TOKEN?.trim()
    if (!sid || !token) return { ok: false, error: 'Faltan TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN en Vercel.' }
    const to = normalizePhone(input.to)
    const from = normalizePhone(input.routeKey)
    if (!to || !from) return { ok: false, error: 'Número inválido.' }
    try {
      const res = await fetchImpl(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({ From: `whatsapp:${from}`, To: `whatsapp:${to}`, Body: input.text }).toString(),
        signal: AbortSignal.timeout(10_000),
      })
      let j: { sid?: string; message?: string; code?: number } = {}
      try { j = (await res.json()) as typeof j } catch { /* sin cuerpo legible */ }
      if (res.ok) return { ok: true, externalId: j.sid }
      const hint = j.code === 63016 ? ' (pasaron más de 24 horas desde el último mensaje del cliente: WhatsApp exige una plantilla aprobada)' : ''
      return { ok: false, error: `Twilio respondió ${res.status}${j.code ? ` (código ${j.code})` : ''}${j.message ? `: ${j.message.replace(/\s+/g, ' ').slice(0, 160)}` : ''}${hint}` }
    } catch (err) {
      return { ok: false, error: err instanceof Error && err.name === 'TimeoutError' ? 'Twilio tardó demasiado en responder.' : 'No se pudo conectar con Twilio.' }
    }
  },
}
