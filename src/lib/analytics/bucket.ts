/** Utilidades puras de fechas y métricas (sin dependencias de servidor). */
const TZ = 'America/El_Salvador'
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

/** Minutos de atención humana que se estima que ahorra cada respuesta de la IA. */
export const MINUTES_PER_REPLY = 2

const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })

export function dayKey(d: Date | string): string {
  return dayFmt.format(typeof d === 'string' ? new Date(d) : d)
}

/** "2026-11-14" → "14 nov" */
export function dayLabel(key: string): string {
  const [, m, d] = key.split('-')
  return `${Number(d)} ${MONTHS[Number(m) - 1]}`
}

/** "2026-11" → "nov" */
export function monthLabel(key: string): string {
  return MONTHS[Number(key.split('-')[1]) - 1]
}

export function sum(values: number[]): number {
  return values.reduce((a, b) => a + b, 0)
}

/** Variación porcentual; null cuando no hay período previo con qué comparar. */
export function pctChange(current: number, previous: number): number | null {
  if (previous <= 0) return null
  return Math.round(((current - previous) / previous) * 100)
}

export function hoursSaved(replies: number): number {
  return Math.round(((replies * MINUTES_PER_REPLY) / 60) * 10) / 10
}

export function formatNumber(n: number): string {
  return n.toLocaleString('es-SV')
}
