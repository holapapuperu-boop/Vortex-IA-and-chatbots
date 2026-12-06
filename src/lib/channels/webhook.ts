// Recepción del webhook: verifica, interpreta y responde AL INSTANTE. El trabajo pesado (IA, envío) se programa para después
// de responder, porque los proveedores esperan la respuesta pocos segundos y reintentan si tardas. Puro: sin red ni base.
import type { ChannelAdapter, Env, InboundMessage, WebhookRequest } from './types'

export const MAX_WEBHOOK_BODY_CHARS = 64_000

export interface WebhookResponse {
  status: number
  contentType: string
  body: string
}

const text = (status: number, body: string): WebhookResponse => ({ status, contentType: 'text/plain; charset=utf-8', body })

/**
 * `urls`: direcciones con las que se intenta validar la firma (la configurada en la app y la que vio el servidor).
 * Basta con que una valide: la firma depende de la URL exacta y detrás de un proxy puede diferir en detalles.
 */
export function receiveWebhook(p: {
  adapter: ChannelAdapter
  env: Env
  req: WebhookRequest
  urls: string[]
  /** Se llama con los mensajes válidos; debe programar el trabajo y volver enseguida */
  schedule: (messages: InboundMessage[]) => void
}): WebhookResponse {
  const { adapter, env, req } = p

  if (!adapter.isConfigured(env)) return text(503, `Falta configurar ${adapter.requiredEnv.join(', ')} en Vercel.`)

  if (req.method === 'GET') {
    const h = adapter.handshake?.(req, env)
    return h ? text(h.status, h.body) : text(405, 'method not allowed')
  }
  if (req.method !== 'POST') return text(405, 'method not allowed')
  if (req.rawBody.length > (adapter.maxBodyChars ?? MAX_WEBHOOK_BODY_CHARS)) return text(413, 'payload too large')

  // Sin firma válida no se procesa NADA: cualquiera podría escribirle al asistente haciéndose pasar por un cliente
  const valid = [...new Set(p.urls)].some((url) => adapter.verifySignature({ ...req, url }, env))
  if (!valid) return text(403, 'invalid signature')

  let messages: InboundMessage[]
  try {
    messages = adapter.parse(req)
  } catch {
    // Firma válida pero contenido que no tiene el formato esperado: el emisor debe enterarse (no es un "200 y a callar")
    return text(400, 'invalid payload')
  }
  if (messages.length > 0) p.schedule(messages)
  return adapter.ack()
}
