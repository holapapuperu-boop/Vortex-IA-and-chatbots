import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { isSubscriptionExpired } from '@/lib/payments/period'

export type QuotaDenial =
  | 'no_subscription'
  | 'inactive_subscription'
  | 'expired_subscription'
  | 'inactive_organization'
  | 'limit_reached'

export interface MessageQuota {
  allowed: boolean
  used: number
  limit: number
  reason?: QuotaDenial
}

export const QUOTA_MESSAGES: Record<QuotaDenial, string> = {
  no_subscription: 'Tu negocio no tiene un plan asignado. Contacta a VORTEX Digital Solutions.',
  inactive_subscription: 'Tu suscripción no está activa. Contacta a VORTEX Digital Solutions.',
  expired_subscription: 'Tu suscripción venció. Realiza tu pago para reactivar el servicio.',
  inactive_organization: 'Tu cuenta está suspendida. Contacta a VORTEX Digital Solutions.',
  limit_reached: 'Alcanzaste el límite de mensajes de tu plan este mes.',
}

/**
 * Verifica si la organización puede consumir IA ahora mismo:
 * organización activa + suscripción activa/en prueba + mensajes del mes bajo el límite del plan.
 * Cada llamada al proveedor registrada en usage_records cuenta como un mensaje.
 */
export async function getMessageQuota(orgId: string): Promise<MessageQuota> {
  const admin = createAdminClient()

  const now = new Date()
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString()

  const [{ data: org }, { data: sub }, { count }] = await Promise.all([
    admin.from('organizations').select('status').eq('id', orgId).maybeSingle(),
    admin.from('subscriptions').select('status, current_period_end, plans(message_limit)').eq('organization_id', orgId).maybeSingle(),
    admin
      .from('usage_records')
      .select('*', { count: 'exact', head: true })
      .eq('organization_id', orgId)
      .gte('created_at', monthStart),
  ])

  const used = count ?? 0
  const limit = sub?.plans?.message_limit ?? 0

  if (org?.status !== 'active') return { allowed: false, used, limit, reason: 'inactive_organization' }
  if (!sub) return { allowed: false, used, limit, reason: 'no_subscription' }
  if (sub.status !== 'active' && sub.status !== 'trialing') {
    return { allowed: false, used, limit, reason: 'inactive_subscription' }
  }
  // Sin esto una prueba o un mes pagado nunca "vencería": se bloquea al terminar el período (+3 días de gracia si estaba activa)
  if (isSubscriptionExpired(sub.status, sub.current_period_end)) {
    return { allowed: false, used, limit, reason: 'expired_subscription' }
  }
  if (used >= limit) return { allowed: false, used, limit, reason: 'limit_reached' }

  return { allowed: true, used, limit }
}

export async function recordUsage(params: {
  organizationId: string
  assistantId: string
  provider: string
  model: string
  inputTokens: number
  outputTokens: number
  usageType: 'chat' | 'test'
}): Promise<void> {
  const admin = createAdminClient()
  const { error } = await admin.from('usage_records').insert({
    organization_id: params.organizationId,
    assistant_id: params.assistantId,
    provider: params.provider,
    model: params.model,
    input_tokens: params.inputTokens,
    output_tokens: params.outputTokens,
    // Costo en USD: se calculará cuando haya tabla de precios por modelo
    total_cost: 0,
    usage_type: params.usageType,
  })
  if (error) console.error('[usage] no se pudo registrar el consumo:', error.message)
}

export interface QuotaReservation extends MessageQuota {
  usageId?: string
}

/**
 * Verifica y reserva atómicamente un espacio en la cuota mensual usando advisory lock en Postgres.
 * Evita que múltiples peticiones concurrentes superen `message_limit`.
 */
export async function reserveMessageQuota(params: {
  organizationId: string
  assistantId: string
  provider: string
  model: string
  usageType: 'chat' | 'test'
}): Promise<QuotaReservation> {
  const admin = createAdminClient()
  const { data, error } = await admin.rpc('reserve_ai_quota', {
    p_org_id: params.organizationId,
    p_assistant_id: params.assistantId,
    p_provider: params.provider,
    p_model: params.model,
    p_usage_type: params.usageType,
  })

  if (error) {
    console.error('[quota] reserve_ai_quota error:', error.message)
    throw new Error('No se pudo verificar la cuota de mensajes')
  }

  const row = Array.isArray(data) ? data[0] : data
  if (!row) throw new Error('Respuesta vacía al verificar cuota')

  return {
    allowed: row.allowed,
    used: row.used,
    limit: row.limit_val,
    reason: (row.reason as QuotaDenial | null) ?? undefined,
    usageId: row.usage_id ?? undefined,
  }
}

export async function finalizeUsage(usageId: string, inputTokens: number, outputTokens: number): Promise<void> {
  const admin = createAdminClient()
  const { error } = await admin
    .from('usage_records')
    .update({ input_tokens: inputTokens, output_tokens: outputTokens })
    .eq('id', usageId)
  if (error) console.error('[usage] no se pudo actualizar tokens:', error.message)
}

export async function releaseQuotaReservation(usageId: string): Promise<void> {
  const admin = createAdminClient()
  const { error } = await admin.from('usage_records').delete().eq('id', usageId)
  if (error) console.error('[usage] no se pudo liberar reserva de cuota:', error.message)
}
