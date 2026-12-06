// Textos de citas en español (puro).
import { zonedParts, type ZonedParts } from './time'
import type { Slot, Unavailable } from './slots'

const DAYS: Record<ZonedParts['weekday'], string> = { mon: 'lunes', tue: 'martes', wed: 'miércoles', thu: 'jueves', fri: 'viernes', sat: 'sábado', sun: 'domingo' }
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

/** "miércoles 2 de diciembre a las 3:00 p. m." */
export function formatWhen(date: string, time: string, weekday: ZonedParts['weekday']): string {
  const [, m, d] = date.split('-').map(Number)
  const h = Number(time.slice(0, 2))
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${DAYS[weekday]} ${d} de ${MONTHS[m - 1]} a las ${h12}:${time.slice(3, 5)} ${h < 12 ? 'a. m.' : 'p. m.'}`
}

export const formatSlot = (s: Slot, tz: string) => formatWhen(s.date, s.time, zonedParts(s.start, tz).weekday)
export const formatInstant = (d: Date, tz: string) => { const z = zonedParts(d, tz); return formatWhen(z.date, z.time, z.weekday) }

const WHY: Record<Unavailable, string> = {
  closed: 'ese día no atendemos',
  not_a_slot: 'ese horario no está en la agenda',
  past: 'esa fecha ya pasó',
  notice: 'se necesita un poco más de anticipación',
  too_far: 'está muy lejos en el calendario',
  full: 'ese horario ya está ocupado',
}

export function unavailableText(reason: Unavailable, alternatives: Slot[], tz: string): string {
  const base = `No pude reservar ese horario: ${WHY[reason]}.`
  if (alternatives.length === 0) return `${base} Por ahora no veo horarios libres; una persona del negocio te ayudará a coordinar.`
  return `${base} Tengo disponible: ${alternatives.map((a) => formatSlot(a, tz)).join('; ')}. ¿Cuál te sirve?`
}

export function bookedText(p: { name: string | null; when: string; confirmed: boolean; business: string }): string {
  const who = p.name ? `, ${p.name}` : ''
  return p.confirmed
    ? `✅ Listo${who}: tu cita en ${p.business} quedó confirmada para el ${p.when}.`
    : `✅ Listo${who}: registré tu solicitud de cita para el ${p.when}. Una persona de ${p.business} te la confirmará.`
}

export const MISSING_DATA_TEXT = 'Para reservar necesito el día y la hora exactos (por ejemplo, el martes 2 de diciembre a las 3:00 p. m.).'
