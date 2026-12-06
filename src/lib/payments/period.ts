/** Lógica pura de períodos de suscripción (sin dependencias, fácil de probar). */

const DAY_MS = 86_400_000

/** Suma meses calendario sin desbordar (31 ene + 1 mes = 28/29 feb, no 3 mar). */
export function addMonths(date: Date, months: number): Date {
  const d = new Date(date.getTime())
  const day = d.getUTCDate()
  d.setUTCDate(1)
  d.setUTCMonth(d.getUTCMonth() + months)
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()
  d.setUTCDate(Math.min(day, lastDay))
  return d
}

/**
 * Período que corresponde a un pago recibido en `paidAt`.
 * - Suscripción activa y vigente: el nuevo mes se encadena al final del anterior (no se pierden días por pagar antes).
 * - En prueba, vencida o cancelada: el período empieza al momento del pago (la prueba restante no se acumula).
 */
export function nextPeriod(params: {
  status: string
  currentPeriodEnd: string | null
  paidAt: Date
}): { start: Date; end: Date } {
  const currentEnd = params.currentPeriodEnd ? new Date(params.currentPeriodEnd) : null
  if (params.status === 'active' && currentEnd && currentEnd.getTime() > params.paidAt.getTime()) {
    return { start: currentEnd, end: addMonths(currentEnd, 1) }
  }
  return { start: params.paidAt, end: addMonths(params.paidAt, 1) }
}

/** Días de gracia tras el fin del período antes de bloquear el servicio. */
const GRACE_DAYS: Record<string, number> = { active: 3, trialing: 0 }

/** ¿La suscripción ya venció (considerando la gracia)? Sin fecha de fin nunca vence. */
export function isSubscriptionExpired(status: string, periodEnd: string | null, now: Date = new Date()): boolean {
  if (!periodEnd) return false
  const graceMs = (GRACE_DAYS[status] ?? 0) * DAY_MS
  return new Date(periodEnd).getTime() + graceMs < now.getTime()
}
