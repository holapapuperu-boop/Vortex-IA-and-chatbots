import { NextResponse, type NextRequest } from 'next/server'
import { createRateLimiter } from '@/lib/chat/rate-limit'
import { ChatRequestSchema, MAX_BODY_CHARS, SlugSchema, type ChatErrorBody } from '@/lib/chat/schema'
import { handlePublicChat } from '@/lib/chat/service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
// El proveedor de IA puede tardar (el motor corta a los 45 s). Sin esto Vercel puede cortar antes (límite según tu plan de Vercel).
export const maxDuration = 60

// Frenos por instancia (ver rate-limit.ts): por visitante y por negocio, para acotar el costo.
const perVisitor = createRateLimiter({ limit: 15, windowMs: 60_000 })
const perBusiness = createRateLimiter({ limit: 120, windowMs: 60_000 })

const NO_STORE = { 'Cache-Control': 'no-store' }

function json(body: object, status: number, extra: Record<string, string> = {}) {
  return NextResponse.json(body, { status, headers: { ...NO_STORE, ...extra } })
}

function clientIp(request: NextRequest): string {
  // En Vercel x-forwarded-for lo establece la plataforma; el primer valor es el cliente.
  return request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug: rawSlug } = await params
  const slug = SlugSchema.safeParse(rawSlug)
  if (!slug.success) {
    return json({ error: 'Este asistente no existe.', code: 'not_found' } satisfies ChatErrorBody, 404)
  }

  const visitor = perVisitor.check(`${slug.data}:${clientIp(request)}`)
  const business = perBusiness.check(slug.data)
  if (!visitor.allowed || !business.allowed) {
    const retry = Math.max(visitor.retryAfterSec, business.retryAfterSec)
    return json(
      { error: 'Estás enviando mensajes muy rápido. Espera unos segundos e intenta de nuevo.', code: 'rate_limited' } satisfies ChatErrorBody,
      429,
      { 'Retry-After': String(retry) }
    )
  }

  // Se lee como texto para poder limitar el tamaño antes de interpretarlo.
  let raw: string
  try {
    raw = await request.text()
  } catch {
    return json({ error: 'Solicitud inválida.', code: 'invalid_request' } satisfies ChatErrorBody, 400)
  }
  if (raw.length > MAX_BODY_CHARS) {
    return json({ error: 'Solicitud demasiado grande.', code: 'invalid_request' } satisfies ChatErrorBody, 413)
  }

  let payload: unknown
  try {
    payload = JSON.parse(raw)
  } catch {
    return json({ error: 'Solicitud inválida.', code: 'invalid_request' } satisfies ChatErrorBody, 400)
  }

  const parsed = ChatRequestSchema.safeParse(payload)
  if (!parsed.success) {
    // Solo se muestran los mensajes en español definidos en el esquema; los textos internos de Zod
    // (campos desconocidos, tipos incorrectos) no se devuelven al visitante.
    const issue = parsed.error.issues[0]
    const friendly = issue && ['too_small', 'too_big', 'custom', 'invalid_string'].includes(issue.code)
    return json(
      { error: friendly ? issue.message : 'Solicitud inválida.', code: 'invalid_request' } satisfies ChatErrorBody,
      400
    )
  }

  try {
    const result = await handlePublicChat({ slug: slug.data, ...parsed.data })
    return json(result.body, result.status)
  } catch (err) {
    console.error('[chat] error inesperado:', err)
    return json({ error: 'Ocurrió un error inesperado. Intenta de nuevo.', code: 'server_error' } satisfies ChatErrorBody, 500)
  }
}
