import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_BOOKING, parseBookingSettings, BookingSettingsSchema } from '../src/lib/booking/settings'
import { zonedToUtc, zonedParts, addDays, weekdayOf } from '../src/lib/booking/time'
import { daySlots, validateBooking, nextFreeSlots } from '../src/lib/booking/slots'
import { extractBooking } from '../src/lib/booking/marker'
import { formatWhen, unavailableText, bookedText } from '../src/lib/booking/format'
import { bookingPrompt } from '../src/lib/booking/prompt'

const TZ = 'America/El_Salvador' // UTC-6 sin horario de verano
const S = { ...DEFAULT_BOOKING, enabled: true }
// Lunes 30-nov-2026 08:00 hora local = 14:00 UTC
const NOW = new Date('2026-11-30T14:00:00Z')

test('zona horaria: ida y vuelta', () => {
  const d = zonedToUtc('2026-12-02', '15:00', TZ)!
  assert.equal(d.toISOString(), '2026-12-02T21:00:00.000Z')
  assert.deepEqual(zonedParts(d, TZ), { date: '2026-12-02', time: '15:00', weekday: 'wed' })
  assert.equal(zonedToUtc('2026-02-30', '10:00', TZ), null)
  assert.equal(zonedToUtc('2026-12-02', '25:00', TZ), null)
  assert.equal(addDays('2026-12-31', 1), '2027-01-01')
  assert.equal(weekdayOf('2026-12-02'), 'wed')
})

test('settings: defaults válidos, estricto y corrupto → null', () => {
  assert.ok(BookingSettingsSchema.safeParse(DEFAULT_BOOKING).success)
  assert.equal(parseBookingSettings(null), null)
  assert.equal(parseBookingSettings({ enabled: true, extra: 1 }), null)
  assert.equal(parseBookingSettings({ week: { mon: [{ from: '10:00', to: '09:00' }] } }), null)
  assert.equal(parseBookingSettings({ enabled: true })?.slotMinutes, 30)
})

test('daySlots: rejilla, cerrado y feriados', () => {
  assert.equal(daySlots(S, TZ, '2026-12-02').length, 16) // 9-17 / 30min
  assert.equal(daySlots(S, TZ, '2026-12-06').length, 0) // domingo
  assert.equal(daySlots({ ...S, closedDates: ['2026-12-02'] }, TZ, '2026-12-02').length, 0)
})

test('validateBooking: ok y motivos', () => {
  assert.equal(validateBooking(S, TZ, [], NOW, '2026-12-02', '15:00').ok, true)
  const r = (d: string, t: string, busy = [] as { start: Date; end: Date }[]) => validateBooking(S, TZ, busy, NOW, d, t)
  const why = (v: ReturnType<typeof r>) => (v.ok ? 'ok' : v.reason)
  assert.equal(why(r('2026-12-06', '10:00')), 'closed')
  assert.equal(why(r('2026-12-02', '15:10')), 'not_a_slot')
  assert.equal(why(r('2026-11-29', '10:00')), 'past')
  assert.equal(why(r('2026-11-30', '09:00')), 'notice') // 1h de anticipación < 2h
  assert.equal(why(r('2027-03-01', '10:00')), 'too_far')
  const busy = [{ start: zonedToUtc('2026-12-02', '15:00', TZ)!, end: zonedToUtc('2026-12-02', '15:30', TZ)! }]
  const full = r('2026-12-02', '15:00', busy)
  assert.equal(why(full), 'full')
  assert.ok(!full.ok && full.alternatives.length > 0 && !full.alternatives.some((a) => a.date === '2026-12-02' && a.time === '15:00'))
  assert.equal(validateBooking({ ...S, capacity: 2 }, TZ, busy, NOW, '2026-12-02', '15:00').ok, true)
})

test('nextFreeSlots respeta anticipación', () => {
  const s = nextFreeSlots(S, TZ, [], NOW, '2026-11-30', 2)
  assert.equal(s[0].time, '10:00') // 08:00 + 2h
})

test('marcador: extrae, valida y siempre limpia el texto', () => {
  const ok = extractBooking('Voy a registrar tu cita [[CITA: servicio=Examen visual; fecha=2026-12-02; hora=9:30; nombre=Ana Pérez; telefono=7777-1234]]')
  assert.equal(ok.text, 'Voy a registrar tu cita')
  assert.deepEqual(ok.request, { service: 'Examen visual', date: '2026-12-02', time: '09:30', name: 'Ana Pérez', phone: '7777-1234' })
  const bad = extractBooking('Hola [[CITA: fecha=mañana; hora=tarde]]')
  assert.equal(bad.text, 'Hola')
  assert.equal(bad.request, null)
  assert.equal(bad.hadMarker, true)
  assert.equal(extractBooking('sin marcador').hadMarker, false)
  assert.equal(extractBooking('x [[CITA: fecha=2026-12-02; hora=10:00]] y [[CITA: fecha=2026-12-03; hora=11:00]]').request?.date, '2026-12-02')
})

test('textos y prompt', () => {
  assert.equal(formatWhen('2026-12-02', '15:00', 'wed'), 'miércoles 2 de diciembre a las 3:00 p. m.')
  assert.equal(formatWhen('2026-12-02', '00:30', 'wed'), 'miércoles 2 de diciembre a las 12:30 a. m.')
  assert.match(unavailableText('full', [], TZ), /una persona/)
  assert.match(bookedText({ name: 'Ana', when: 'x', confirmed: false, business: 'Óptica Sol' }), /confirmará/)
  const p = bookingPrompt(S, TZ, NOW)
  assert.match(p, /2026-11-30/)
  assert.match(p, /\[\[CITA:/)
  assert.match(p, /Sábado: cerrado/)
})
