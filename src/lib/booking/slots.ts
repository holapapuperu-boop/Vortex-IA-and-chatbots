// Disponibilidad y validación de una cita. Puro: recibe las citas ya ocupadas y "ahora".
import { toMinutes, type BookingSettings } from './settings'
import { addDays, weekdayOf, zonedParts, zonedToUtc } from './time'

export interface Busy { start: Date; end: Date }

export interface Slot { date: string; time: string; start: Date; end: Date }

const pad = (n: number) => String(n).padStart(2, '0')
const hhmm = (min: number) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`

/** Cuántas citas existentes se cruzan con [start, end). */
export function overlapCount(busy: Busy[], start: Date, end: Date): number {
  let n = 0
  for (const b of busy) if (b.start < end && b.end > start) n++
  return n
}

/** Horarios (de la rejilla del negocio) de UN día, sin filtrar por disponibilidad. */
export function daySlots(s: BookingSettings, tz: string, date: string): Slot[] {
  if (s.closedDates.includes(date)) return []
  const out: Slot[] = []
  for (const r of s.week[weekdayOf(date)]) {
    for (let m = toMinutes(r.from); m + s.slotMinutes <= toMinutes(r.to); m += s.slotMinutes) {
      const start = zonedToUtc(date, hhmm(m), tz)
      if (start) out.push({ date, time: hhmm(m), start, end: new Date(start.getTime() + s.slotMinutes * 60_000) })
    }
  }
  return out
}

export type Unavailable = 'closed' | 'not_a_slot' | 'past' | 'notice' | 'too_far' | 'full'

const freeNow = (s: BookingSettings, slot: Slot, busy: Busy[], now: Date) =>
  slot.start.getTime() >= now.getTime() + s.minNoticeHours * 3_600_000 &&
  slot.start.getTime() <= now.getTime() + s.maxDaysAhead * 86_400_000 &&
  overlapCount(busy, slot.start, slot.end) < s.capacity

/** Próximos horarios libres (hasta `count`), empezando por `fromDate` (inclusive). */
export function nextFreeSlots(s: BookingSettings, tz: string, busy: Busy[], now: Date, fromDate: string, count = 3, maxDays = 21): Slot[] {
  const out: Slot[] = []
  for (let i = 0; i <= maxDays && out.length < count; i++) {
    for (const slot of daySlots(s, tz, addDays(fromDate, i))) {
      if (freeNow(s, slot, busy, now)) out.push(slot)
      if (out.length >= count) break
    }
  }
  return out
}

export type Validation =
  | { ok: true; slot: Slot }
  | { ok: false; reason: Unavailable; alternatives: Slot[] }

/** ¿Se puede reservar exactamente esa fecha y hora (en la zona del negocio)? Si no, propone alternativas cercanas. */
export function validateBooking(s: BookingSettings, tz: string, busy: Busy[], now: Date, date: string, time: string): Validation {
  const fail = (reason: Unavailable): Validation => ({ ok: false, reason, alternatives: nextFreeSlots(s, tz, busy, now, zonedParts(now, tz).date <= date ? date : zonedParts(now, tz).date) })
  const start = zonedToUtc(date, time, tz)
  if (!start) return fail('not_a_slot')
  if (start.getTime() < now.getTime()) return fail('past')
  if (start.getTime() > now.getTime() + s.maxDaysAhead * 86_400_000) return fail('too_far')
  const grid = daySlots(s, tz, date)
  if (grid.length === 0) return fail('closed')
  const slot = grid.find((g) => g.time === time)
  if (!slot) return fail('not_a_slot')
  if (start.getTime() < now.getTime() + s.minNoticeHours * 3_600_000) return fail('notice')
  if (overlapCount(busy, slot.start, slot.end) >= s.capacity) return fail('full')
  return { ok: true, slot }
}
