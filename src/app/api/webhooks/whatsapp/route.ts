import { type NextRequest } from 'next/server'
import { z } from 'zod'
import { isInternalAuthorized } from '@/lib/channels/baileys'
import { scheduleTurn } from '@/lib/channels/service'
import { createRateLimiter } from '@/lib/chat/rate-limit'

// Servidor de Baileys → app: "despertador". NO trae mensajes: solo {turn_id, organization_id}. Los mensajes ya están guardados
// en la cola persistente (whatsapp_inbox); aquí se reclama el turno y se atiende. Responde 200 AL INSTANTE y trabaja después
// (la IA tarda y Vercel cortaría una petición larga). Si esta tarea en segundo plano se pierde, no se pierde el mensaje: el
// candado del turno vence y el VPS lo vuelve a despertar (barrido cada 60 s).
// Ruta pública para el middleware de sesiones: se protege con `Authorization: Bearer <VORTEX_INTERNAL_SECRET>`.
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const BodySchema = z.object({ turn_id: z.string().uuid(), organization_id: z.string().uuid() }).strict()

// Freno por instancia contra ráfagas; solo cuenta peticiones ya autenticadas
const limiter = createRateLimiter({ limit: 600, windowMs: 60_000 })

const reply = (status: number, contentType: string, body: string) =>
  new Response(body, { status, headers: { 'Content-Type': contentType, 'Cache-Control': 'no-store' } })

export async function POST(request: NextRequest) {
  const secret = process.env.VORTEX_INTERNAL_SECRET
  // 503 (no 401) si falta configurar: así el servidor de Baileys lo muestra como "falta configurar variables en Vercel"
  if ((secret?.trim().length ?? 0) < 32) return reply(503, 'text/plain', 'not configured')
  if (!isInternalAuthorized(request.headers.get('authorization') ?? undefined, secret)) return reply(401, 'text/plain', 'unauthorized')

  // El cuerpo es diminuto; se rechaza todo lo demás sin leerlo entero
  if (Number(request.headers.get('content-length') ?? 0) > 2_000) return reply(413, 'text/plain', 'payload too large')
  let body: z.infer<typeof BodySchema>
  try {
    body = BodySchema.parse(JSON.parse(await request.text()))
  } catch {
    return reply(400, 'text/plain', 'invalid payload')
  }

  // 429 (no 200): el servidor de Baileys reintenta y el barrido de recuperación también
  if (!limiter.check('baileys').allowed) return reply(429, 'text/plain', 'too many requests')
  scheduleTurn(body.organization_id.toLowerCase(), body.turn_id.toLowerCase())
  return reply(200, 'application/json; charset=utf-8', '{"ok":true}')
}

export function GET() {
  return reply(405, 'text/plain', 'method not allowed')
}
