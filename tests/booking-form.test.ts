import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseBookingForm } from '../src/lib/booking/form'

const base: Record<string, string> = { enabled: 'on', slotMinutes: '30', capacity: '1', minNoticeHours: '2', maxDaysAhead: '30', from_mon: '09:00', to_mon: '17:00', closedDates: '2026-12-25\n2026-12-25, 2027-01-01' }
const read = (o: Record<string, string>) => (n: string) => o[n] ?? null

test('formulario válido: un rango por día, vacío = cerrado, fechas sin repetir', () => {
  const r = parseBookingForm(read(base))
  assert.ok(r.ok)
  if (r.ok) {
    assert.deepEqual(r.settings.week.mon, [{ from: '09:00', to: '17:00' }])
    assert.deepEqual(r.settings.week.tue, [])
    assert.deepEqual(r.settings.closedDates, ['2026-12-25', '2027-01-01'])
    assert.equal(r.settings.autoConfirm, false)
  }
})
test('rechaza horas al revés, números fuera de rango y fechas mal escritas', () => {
  assert.equal(parseBookingForm(read({ ...base, from_mon: '18:00' })).ok, false)
  assert.equal(parseBookingForm(read({ ...base, slotMinutes: '5' })).ok, false)
  assert.equal(parseBookingForm(read({ ...base, capacity: 'x' })).ok, false)
  assert.equal(parseBookingForm(read({ ...base, closedDates: '25/12/2026' })).ok, false)
})
test('activar sin ningún día abierto no se permite; apagado sí', () => {
  const none = { ...base, from_mon: '', to_mon: '' }
  const on = parseBookingForm(read(none))
  assert.ok(!on.ok && /al menos un día/.test(on.error))
  assert.equal(parseBookingForm(read({ ...none, enabled: '' })).ok, true)
})
