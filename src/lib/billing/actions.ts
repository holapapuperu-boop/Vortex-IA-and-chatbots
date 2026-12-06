'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createAdminClient } from '@/lib/supabase/admin'
import { requireAdmin } from '@/lib/auth/guards'
import type { ActionResult } from '@/lib/auth/actions'
import { PAYMENT_METHODS } from '@/lib/payments/catalog'
import { registerPayment } from '@/lib/payments/service'
import { PaymentError, createRecurringLink, isWompiConfigured } from '@/lib/payments/wompi'

const fail = (error: string): { success: false; error: string } => ({ success: false, error })

// ============================================================
// Generar enlace de cobro automático (Wompi)
// ============================================================

export async function createWompiLinkAction(subscriptionId: string): Promise<ActionResult<{ url: string }>> {
  const admin = await requireAdmin()
  if (!admin) return fail('Sin permisos')

  const id = z.string().uuid().safeParse(subscriptionId)
  if (!id.success) return fail('Suscripción inválida')
  if (!isWompiConfigured()) return fail('Wompi no está configurado: faltan WOMPI_APP_ID y WOMPI_API_SECRET')

  const db = createAdminClient()
  const { data: sub } = await db
    .from('subscriptions')
    .select('id, provider_subscription_id, payment_link_url, organizations(name), plans(name, monthly_price)')
    .eq('id', id.data)
    .maybeSingle()

  if (!sub || !sub.organizations || !sub.plans) return fail('Suscripción no encontrada')
  if (sub.payment_link_url) {
    return fail('Esta suscripción ya tiene un enlace. Para generar otro, desactiva el anterior en el panel de Wompi y límpialo aquí.')
  }

  try {
    // Wompi cobra el mismo día de cada mes: se limita a 28 para que exista en todos los meses
    const dayOfMonth = Math.min(new Date().getDate(), 28)
    const link = await createRecurringLink({
      name: `${sub.plans.name} — ${sub.organizations.name}`,
      description: `Suscripción mensual a VORTEX Platform (${sub.plans.name})`,
      amount: sub.plans.monthly_price,
      dayOfMonth,
    })

    const { error } = await db
      .from('subscriptions')
      .update({
        payment_provider: 'wompi_sv',
        provider_subscription_id: link.id,
        payment_link_url: link.url,
      })
      .eq('id', sub.id)

    if (error) {
      // El enlace ya existe en Wompi: dejar el id en el log para no perderlo
      console.error('[billing] enlace creado en Wompi pero no guardado:', link, error.message)
      return fail('El enlace se creó en Wompi pero no se pudo guardar. Revisa el log del servidor.')
    }

    revalidatePath('/dashboard/billing')
    return { success: true, data: { url: link.url } }
  } catch (err) {
    console.error('[billing] createWompiLink:', err)
    return fail(err instanceof PaymentError ? `${err.message}${err.detail ? ` — ${err.detail}` : ''}` : 'No se pudo crear el enlace')
  }
}

/** Desvincula el enlace guardado (úsalo después de desactivarlo en el panel de Wompi). */
export async function clearPaymentLinkAction(subscriptionId: string): Promise<ActionResult> {
  if (!(await requireAdmin())) return fail('Sin permisos')
  const id = z.string().uuid().safeParse(subscriptionId)
  if (!id.success) return fail('Suscripción inválida')

  const { error } = await createAdminClient()
    .from('subscriptions')
    .update({ payment_provider: null, provider_subscription_id: null, payment_link_url: null })
    .eq('id', id.data)

  if (error) return fail('No se pudo limpiar el enlace')
  revalidatePath('/dashboard/billing')
  return { success: true }
}

// ============================================================
// Registrar pago manual (transferencia, efectivo…)
// ============================================================

const ManualPaymentSchema = z.object({
  subscription_id: z.string().uuid('Suscripción inválida'),
  amount: z.coerce.number().positive('El monto debe ser mayor a 0').max(100_000, 'Monto demasiado alto'),
  method: z.enum(PAYMENT_METHODS, { errorMap: () => ({ message: 'Método inválido' }) }),
  paid_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida').optional().or(z.literal('')),
  reference: z.string().trim().max(100, 'Referencia muy larga').optional(),
  notes: z.string().trim().max(500, 'Notas muy largas').optional(),
})

export async function recordManualPaymentAction(
  _prev: ActionResult<{ periodEnd: string }>,
  formData: FormData
): Promise<ActionResult<{ periodEnd: string }>> {
  const admin = await requireAdmin()
  if (!admin) return fail('Sin permisos')

  const parsed = ManualPaymentSchema.safeParse({
    subscription_id: formData.get('subscription_id') ?? undefined,
    amount: formData.get('amount') ?? undefined,
    method: formData.get('method') ?? undefined,
    paid_on: formData.get('paid_on') ?? undefined,
    reference: formData.get('reference') ?? undefined,
    notes: formData.get('notes') ?? undefined,
  })
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Datos inválidos')

  // Mediodía UTC evita que la zona horaria mueva el día; no se aceptan fechas futuras
  const paidAt = parsed.data.paid_on ? new Date(`${parsed.data.paid_on}T12:00:00Z`) : new Date()
  if (Number.isNaN(paidAt.getTime()) || paidAt.getTime() > Date.now() + 86_400_000) {
    return fail('La fecha de pago no puede estar en el futuro')
  }

  try {
    const result = await registerPayment({
      subscriptionId: parsed.data.subscription_id,
      provider: 'manual',
      providerPaymentId: null,
      amount: parsed.data.amount,
      method: parsed.data.method,
      paidAt,
      reference: parsed.data.reference || null,
      notes: parsed.data.notes || null,
      recordedBy: admin.user.id,
    })
    if (result.status !== 'recorded') return fail('El pago ya estaba registrado')

    revalidatePath('/dashboard/billing')
    revalidatePath('/portal/subscription')
    return { success: true, data: { periodEnd: result.periodEnd } }
  } catch (err) {
    console.error('[billing] recordManualPayment:', err)
    return fail('No se pudo registrar el pago')
  }
}
