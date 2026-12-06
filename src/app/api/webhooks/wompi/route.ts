import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getWompiCredentials } from '@/lib/payments/wompi'
import { registerPayment } from '@/lib/payments/service'
import {
  WOMPI_APPROVED,
  WompiWebhookSchema,
  parseWompiPaidAt,
  verifyWompiSignature,
} from '@/lib/payments/wompi-webhook'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Webhook de Wompi El Salvador: se llama con cada transacción exitosa.
 * Configúralo en https://panel.wompi.sv → tu aplicación → "Notifica via Webhook":
 *   {NEXT_PUBLIC_APP_URL}/api/webhooks/wompi
 */
export async function POST(request: Request) {
  const creds = getWompiCredentials()
  if (!creds) return NextResponse.json({ error: 'not_configured' }, { status: 503 })

  // La firma se calcula sobre el cuerpo EXACTO: leerlo como texto antes de parsear
  const rawBody = await request.text()
  if (!verifyWompiSignature(rawBody, request.headers.get('wompi_hash'), creds.apiSecret)) {
    return NextResponse.json({ error: 'invalid_signature' }, { status: 401 })
  }

  let json: unknown
  try {
    json = JSON.parse(rawBody)
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 })
  }

  const parsed = WompiWebhookSchema.safeParse(json)
  if (!parsed.success) {
    console.error('[wompi] payload inesperado:', parsed.error.issues.slice(0, 3))
    return NextResponse.json({ error: 'invalid_payload' }, { status: 400 })
  }
  const payload = parsed.data

  // Solo pagos aprobados. Respondemos 200 al resto para que Wompi no reintente.
  if (payload.ResultadoTransaccion !== WOMPI_APPROVED) {
    return NextResponse.json({ ok: true, ignored: 'not_approved' })
  }

  // Las transacciones de prueba (EsProductiva=false) no cobran dinero: no deben activar suscripciones en producción
  if (payload.EsProductiva !== true && process.env.NODE_ENV === 'production') {
    return NextResponse.json({ ok: true, ignored: 'test_transaction' })
  }

  const linkId = payload.EnlacePago?.Id
  if (!linkId) {
    console.error('[wompi] pago sin enlace asociado, conciliar a mano:', payload.IdTransaccion)
    return NextResponse.json({ ok: true, ignored: 'no_link' })
  }

  const admin = createAdminClient()
  const { data: sub } = await admin
    .from('subscriptions')
    .select('id, plans(monthly_price)')
    .eq('payment_provider', 'wompi_sv')
    .eq('provider_subscription_id', linkId)
    .maybeSingle()

  if (!sub) {
    // Dinero recibido que no sabemos a quién asignar: dejarlo en el log para conciliación manual
    console.error('[wompi] pago aprobado sin suscripción asociada, conciliar a mano:', {
      transaccion: payload.IdTransaccion,
      enlace: linkId,
      monto: payload.Monto,
      email: payload.cliente?.Email,
    })
    return NextResponse.json({ ok: true, ignored: 'unknown_link' })
  }

  const expectedPrice = sub.plans ? Number(sub.plans.monthly_price) : null
  if (expectedPrice !== null && payload.Monto < expectedPrice - 0.01) {
    console.error('[wompi] monto recibido menor al precio del plan, conciliar a mano:', {
      transaccion: payload.IdTransaccion,
      suscripcion: sub.id,
      esperado: expectedPrice,
      recibido: payload.Monto,
    })
    return NextResponse.json({ ok: true, ignored: 'amount_mismatch' })
  }

  try {
    const result = await registerPayment({
      subscriptionId: sub.id,
      provider: 'wompi_sv',
      providerPaymentId: payload.IdTransaccion,
      amount: payload.Monto,
      method: 'card',
      paidAt: parseWompiPaidAt(payload),
      reference: payload.EnlacePago?.IdentificadorEnlaceComercio ?? null,
    })
    return NextResponse.json({ ok: true, result: result.status })
  } catch (err) {
    console.error('[wompi] error al registrar el pago:', err)
    // 500 → Wompi puede reintentar; el registro es idempotente
    return NextResponse.json({ error: 'processing_failed' }, { status: 500 })
  }
}
