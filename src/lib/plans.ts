import type { Json } from '@/types/database'

/** `plans.features` es un arreglo JSON de textos (ver seed en 001_initial_schema.sql). */
export function planFeatureList(features: Json): string[] {
  return Array.isArray(features)
    ? features.filter((f): f is string => typeof f === 'string')
    : []
}

/**
 * Las citas están incluidas desde el plan "Profesional".
 * Provisional: en la fase de pagos esto pasará a flags explícitos por plan.
 */
export function planAllowsAppointments(
  plan: { name: string; features: Json } | null | undefined
): boolean {
  if (!plan) return false
  if (plan.name !== 'Básico') return true
  return planFeatureList(plan.features).some((f) => f.toLowerCase().includes('cita'))
}

export const SUBSCRIPTION_STATUS_LABELS: Record<string, string> = {
  active: 'Activa',
  trialing: 'En prueba',
  past_due: 'Pago vencido',
  cancelled: 'Cancelada',
}

export function formatUSD(amount: number): string {
  return Number.isInteger(amount)
    ? `$${amount.toLocaleString('es-SV')}`
    : `$${amount.toLocaleString('es-SV', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}
