import { NextResponse, type NextRequest } from 'next/server'
import { createRateLimiter } from '@/lib/chat/rate-limit'
import { LeadRequestSchema, MAX_BODY_CHARS, SlugSchema, type ChatErrorBody } from '@/lib/chat/schema'
import { handleLeadCapture } from '@/lib/chat/service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Pocos intentos: dejar datos de contacto es algo que se hace una o dos veces por conversación.
const perVisitor = createRateLimiter({ limit: 6, windowMs: 60_000 })

const json = (body: object, status: number, extra: Record<string, string> = {}) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store', ...extra } })

const clientIp = (request: NextRequest) => request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'

export async function POST(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug: rawSlug } = await params
  const slug = SlugSchema.safeParse(rawSlug)
  if (!slug.success) return json({ error: 'Este asistente no existe.', code: 'not_found' } satisfies ChatErrorBody, 404)

  const limit = perVisitor.check(`lead:${slug.data}:${clientIp(request)}`)
  if (!limit.allowed) {
    return json(
      { error: 'Demasiados intentos. Espera unos segundos e intenta de nuevo.', code: 'rate_limited' } satisfies ChatErrorBody,
      429,
      { 'Retry-After': String(limit.retryAfterSec) }
    )
  }

  let raw: string
  try {
    raw = await request.text()
  } catch {
    return json({ error: 'Solicitud inválida.', code: 'invalid_request' } satisfies ChatErrorBody, 400)
  }
  if (raw.length > MAX_BODY_CHARS) return json({ error: 'Solicitud demasiado grande.', code: 'invalid_request' } satisfies ChatErrorBody, 413)

  let payload: unknown
  try {
    payload = JSON.parse(raw)
  } catch {
    return json({ error: 'Solicitud inválida.', code: 'invalid_request' } satisfies ChatErrorBody, 400)
  }

  const parsed = LeadRequestSchema.safeParse(payload)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    const friendly = issue && ['too_small', 'too_big', 'custom', 'invalid_string'].includes(issue.code)
    return json({ error: friendly ? issue.message : 'Solicitud inválida.', code: 'invalid_request' } satisfies ChatErrorBody, 400)
  }

  try {
    const result = await handleLeadCapture({ slug: slug.data, ...parsed.data })
    return json(result.body, result.status)
  } catch (err) {
    console.error('[chat] error inesperado al guardar la solicitud:', err)
    return json({ error: 'Ocurrió un error inesperado. Intenta de nuevo.', code: 'server_error' } satisfies ChatErrorBody, 500)
  }
}
