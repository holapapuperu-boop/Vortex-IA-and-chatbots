import 'server-only'

// Envío de correo por Resend (https://resend.com): plan gratuito, sin SDK (una llamada HTTP).
// Sin RESEND_API_KEY los avisos simplemente no se mandan; el resto de la app funciona igual.
// Sin NOTIFY_FROM_EMAIL se usa el remitente de pruebas de Resend, que solo entrega al dueño de la cuenta de Resend.

export const TEST_SENDER = 'VORTEX <onboarding@resend.dev>'

export const isEmailConfigured = () => !!process.env.RESEND_API_KEY?.trim()
export const usingTestSender = () => !process.env.NOTIFY_FROM_EMAIL?.trim()
const sender = () => process.env.NOTIFY_FROM_EMAIL?.trim() || TEST_SENDER

export interface SendResult {
  ok: boolean
  /** Texto corto y seguro para mostrar al administrador (nunca incluye la clave) */
  error?: string
}

export async function sendEmail(p: {
  to: string[]
  subject: string
  text: string
  html: string
  /** Misma clave = Resend no envía dos veces aunque se reintente */
  idempotencyKey?: string
}): Promise<SendResult> {
  const key = process.env.RESEND_API_KEY?.trim()
  if (!key) return { ok: false, error: 'Falta RESEND_API_KEY en Vercel.' }
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        ...(p.idempotencyKey ? { 'Idempotency-Key': p.idempotencyKey.slice(0, 256) } : {}),
      },
      body: JSON.stringify({ from: sender(), to: p.to, subject: p.subject, text: p.text, html: p.html }),
      signal: AbortSignal.timeout(8_000),
    })
    if (res.ok) return { ok: true }
    let detail = ''
    try {
      const j = (await res.json()) as { message?: string }
      detail = typeof j.message === 'string' ? j.message : ''
    } catch { /* sin cuerpo legible */ }
    return { ok: false, error: `Resend respondió ${res.status}${detail ? `: ${detail.replace(/\s+/g, ' ').slice(0, 200)}` : ''}` }
  } catch (err) {
    return { ok: false, error: err instanceof Error && err.name === 'TimeoutError' ? 'Resend tardó demasiado en responder.' : 'No se pudo conectar con Resend.' }
  }
}
