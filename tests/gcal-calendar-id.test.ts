import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseCalendarId } from '../src/lib/gcal/calendar-id'

test('ID de calendario: vacío desconecta, correos válidos pasan, enlaces y basura no', () => {
  assert.deepEqual(parseCalendarId('  '), { ok: true, id: null })
  assert.deepEqual(parseCalendarId(' negocio@gmail.com '), { ok: true, id: 'negocio@gmail.com' })
  assert.equal(parseCalendarId('abc123@group.calendar.google.com').ok, true)
  assert.equal(parseCalendarId('https://calendar.google.com/x').ok, false)
  assert.equal(parseCalendarId('sin arroba').ok, false)
  assert.equal(parseCalendarId('a b@c.com').ok, false)
})
