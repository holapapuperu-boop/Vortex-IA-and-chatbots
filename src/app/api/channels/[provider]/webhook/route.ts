import { type NextRequest } from 'next/server'
import { createRateLimiter } from '@/lib/chat/rate-limit'
import { getAdapter } from '@/lib/channels/registry'
import { scheduleInbound, webhookUrl } from '@/lib/channels/service'
import { receiveWebhook } from '@/lib/channels/webhook'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
// El procesamiento (IA + envío) corre después de responder al proveedor y cuenta dentro de este límite.
export const maxDuration = 60

// Freno por instancia contra ráfagas (ver rate-limit.ts). Solo se aplica a peticiones con firma válida, que ya cuestan IA.
const perProvider = createRateLimiter({ limit: 300, windowMs: 60_000 })

function reply(status: number, contentType: string, body: string) {
  return new Response(body, { status, headers: { 'Content-Type': contentType, 'Cache-Control': 'no-store' } })
}

async function handle(request: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params
  const adapter = getAdapter(provider)
  if (!adapter) return reply(404, 'text/plain', 'not found')

  let rawBody = ''
  if (request.method === 'POST') {
    try { rawBody = await request.text() } catch { return reply(400, 'text/plain', 'bad request') }
  }

  const headers: Record<string, string> = {}
  request.headers.forEach((v, k) => { headers[k.toLowerCase()] = v })
  const query: Record<string, string> = {}
  request.nextUrl.searchParams.forEach((v, k) => { query[k] = v })

  // La firma depende de la URL exacta que el proveedor llamó: se prueba la configurada en la app y la que vio el servidor
  const configured = webhookUrl(provider) + request.nextUrl.search
  const seen = request.url
  const override = process.env[`${provider.toUpperCase()}_WEBHOOK_URL`]?.trim()

  const res = receiveWebhook({
    adapter,
    env: process.env,
    req: { method: request.method, url: configured, headers, rawBody, query },
    urls: [...(override ? [override] : []), configured, seen],
    schedule: (messages) => {
      if (perProvider.check(provider).allowed) scheduleInbound(messages)
      else console.warn(`[canales] ${provider}: demasiados mensajes por minuto; se omitió un lote`)
    },
  })
  return reply(res.status, res.contentType, res.body)
}

export { handle as GET, handle as POST }
