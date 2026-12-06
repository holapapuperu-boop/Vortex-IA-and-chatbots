import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import type { PaymentMethod, PaymentProviderId } from './catalog'

export interface RegisterPaymentInput {
  subscriptionId: string
  provider: PaymentProviderId
  /** Id del pago en la pasarela. Null para pagos manuales. Con valor, el registro es idempotente. */
  providerPaymentId: string | null
  amount: number
  method: PaymentMethod
  paidAt: Date
  reference?: string | null
  notes?: string | null
  recordedBy?: string | null
}

export type RegisterPaymentResult =
  | { status: 'recorded'; paymentId: string; periodEnd: string }
  | { status: 'duplicate' }

/**
 * Registra un pago completado y activa/extiende la suscripción un mes de forma atómica.
 * Idempotente por (provider, provider_payment_id): un webhook repetido no extiende dos veces.
 */
export async function registerPayment(input: RegisterPaymentInput): Promise<RegisterPaymentResult> {
  const admin = createAdminClient()

  const { data, error } = await admin.rpc('register_payment_atomic', {
    p_subscription_id: input.subscriptionId,
    p_provider: input.provider,
    p_provider_payment_id: input.providerPaymentId,
    p_amount: input.amount,
    p_method: input.method,
    p_paid_at: input.paidAt.toISOString(),
    p_reference: input.reference ?? null,
    p_notes: input.notes ?? null,
    p_recorded_by: input.recordedBy ?? null,
  })

  if (error) {
    throw new Error(`No se pudo registrar el pago: ${error.message}`)
  }

  const row = Array.isArray(data) ? data[0] : data
  if (!row) throw new Error('Respuesta vacía al registrar el pago')

  if (row.status === 'duplicate') {
    return { status: 'duplicate' }
  }

  if (!row.payment_id || !row.period_end) {
    throw new Error('Datos incompletos al registrar el pago')
  }

  return { status: 'recorded', paymentId: row.payment_id, periodEnd: row.period_end }
}
