import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { createVerify, generateKeyPairSync } from 'node:crypto'
import { readServiceAccount } from '../src/lib/gcal/credentials'
import { buildAssertion, createTokenSource, GoogleError, TOKEN_URL } from '../src/lib/gcal/auth'
import { toGoogleEvent } from '../src/lib/gcal/event'
import { createGCalClient } from '../src/lib/gcal/client'
import { syncAppointment, type SyncStore } from '../src/lib/gcal/sync'

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } })
const SA = { email: 'vortex@proj.iam.gserviceaccount.com', privateKey }

describe('credenciales', () => {
  test('JSON completo, par de variables y \\n escapados; inválidas → null', () => {
    assert.equal(readServiceAccount({ GOOGLE_SERVICE_ACCOUNT_JSON: JSON.stringify({ client_email: SA.email, private_key: privateKey }) })?.email, SA.email)
    const escaped = privateKey.replace(/\n/g, '\\n')
    assert.equal(readServiceAccount({ GOOGLE_SERVICE_ACCOUNT_EMAIL: SA.email, GOOGLE_PRIVATE_KEY: escaped })?.privateKey, privateKey.trim())
    assert.equal(readServiceAccount({}), null)
    assert.equal(readServiceAccount({ GOOGLE_SERVICE_ACCOUNT_JSON: '{no es json' }), null)
    assert.equal(readServiceAccount({ GOOGLE_SERVICE_ACCOUNT_EMAIL: 'x', GOOGLE_PRIVATE_KEY: 'abc' }), null)
  })
})

describe('token', () => {
  test('el JWT está firmado con RS256 y lleva lo que Google exige', () => {
    const jwt = buildAssertion(SA, 1_700_000_000_000)
    const [h, b, s] = jwt.split('.')
    assert.deepEqual(JSON.parse(Buffer.from(h, 'base64url').toString()), { alg: 'RS256', typ: 'JWT' })
    const claims = JSON.parse(Buffer.from(b, 'base64url').toString())
    assert.equal(claims.iss, SA.email)
    assert.equal(claims.aud, TOKEN_URL)
    assert.equal(claims.exp - claims.iat, 3600)
    assert.ok(createVerify('RSA-SHA256').update(`${h}.${b}`).verify(publicKey, Buffer.from(s, 'base64url')))
  })
  test('reutiliza el token y lo renueva antes de vencer; error claro si Google rechaza', async () => {
    let calls = 0
    let t = 0
    const f = (async () => { calls++; return new Response(JSON.stringify({ access_token: `tok${calls}`, expires_in: 3600 })) }) as typeof fetch
    const src = createTokenSource(SA, f, () => t)
    assert.equal(await src.get(), 'tok1')
    t = 1_000_000
    assert.equal(await src.get(), 'tok1')
    t = 3_400_000 // faltan < 5 min
    assert.equal(await src.get(), 'tok2')
    const bad = createTokenSource(SA, (async () => new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 })) as typeof fetch)
    await assert.rejects(() => bad.get(), /invalid_grant/)
  })
})

describe('evento', () => {
  const a = { id: 'ap1', customer_name: 'Ana\nPérez', customer_contact: '7777-1234', service: 'Examen visual', start_at: '2026-12-02T21:00:00Z', end_at: '2026-12-02T21:30:00Z', status: 'pending' }
  test('pendiente = tentativo, confirmada = confirmado, con zona horaria y sin saltos de línea del cliente', () => {
    const e = toGoogleEvent(a, 'America/El_Salvador')
    assert.equal(e.status, 'tentative')
    assert.match(e.summary, /por confirmar/)
    assert.doesNotMatch(e.summary, /\n/)
    assert.equal(e.start.timeZone, 'America/El_Salvador')
    assert.equal(e.extendedProperties.private.vortexAppointmentId, 'ap1')
    assert.equal(toGoogleEvent({ ...a, status: 'confirmed' }, 'America/El_Salvador').status, 'confirmed')
    assert.equal(toGoogleEvent({ ...a, end_at: null }, 'America/El_Salvador').end.dateTime, '2026-12-02T21:30:00.000Z')
  })
})

function fakeGoogle(handler: (req: { method: string; url: string; body: unknown }) => Response) {
  const log: { method: string; url: string; body: unknown }[] = []
  const f = (async (url: string, init?: RequestInit) => {
    const req = { method: init?.method ?? 'GET', url: String(url), body: init?.body ? JSON.parse(String(init.body)) : undefined }
    log.push(req)
    return handler(req)
  }) as unknown as typeof fetch
  return { client: createGCalClient({ get: async () => 'T' }, f), log }
}
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status })

describe('cliente', () => {
  test('inserta, actualiza y borra (404/410 al borrar = ya no existe)', async () => {
    const g = fakeGoogle((r) => (r.method === 'POST' ? json({ id: 'ev1' }) : r.method === 'DELETE' ? new Response(null, { status: 410 }) : json({})))
    const e = toGoogleEvent({ id: 'x', customer_name: 'A', customer_contact: null, service: null, start_at: '2026-12-02T21:00:00Z', end_at: null, status: 'confirmed' }, 'America/El_Salvador')
    assert.equal(await g.client.insertEvent('cal@group.calendar.google.com', e), 'ev1')
    assert.match(g.log[0].url, /calendars\/cal%40group\.calendar\.google\.com\/events$/)
    await g.client.patchEvent('c', 'ev1', e)
    await g.client.deleteEvent('c', 'ev1')
    assert.deepEqual(g.log.map((l) => l.method), ['POST', 'PATCH', 'DELETE'])
  })
  test('errores con mensaje entendible para el administrador', async () => {
    const g = fakeGoogle(() => json({ error: { message: 'Not Found' } }, 404))
    await assert.rejects(() => g.client.check('x'), /compartido con la cuenta de servicio/)
    const g2 = fakeGoogle(() => json({}, 403))
    await assert.rejects(() => g2.client.check('x'), (e: unknown) => e instanceof GoogleError && /no tiene permiso/.test(e.message))
  })
  test('listBusy: ignora las citas de VORTEX, canceladas, "disponible" y de día completo; pagina', async () => {
    let n = 0
    const g = fakeGoogle(() => {
      n++
      return n === 1
        ? json({ nextPageToken: 'p2', items: [
            { start: { dateTime: '2026-12-02T15:00:00Z' }, end: { dateTime: '2026-12-02T16:00:00Z' } },
            { start: { dateTime: '2026-12-02T17:00:00Z' }, end: { dateTime: '2026-12-02T18:00:00Z' }, extendedProperties: { private: { vortexAppointmentId: 'z' } } },
            { status: 'cancelled', start: { dateTime: '2026-12-02T19:00:00Z' }, end: { dateTime: '2026-12-02T20:00:00Z' } },
          ] })
        : json({ items: [
            { transparency: 'transparent', start: { dateTime: '2026-12-03T15:00:00Z' }, end: { dateTime: '2026-12-03T16:00:00Z' } },
            { start: { date: '2026-12-04' }, end: { date: '2026-12-05' } },
            { start: { dateTime: '2026-12-05T15:00:00Z' }, end: { dateTime: '2026-12-05T16:00:00Z' } },
          ] })
    })
    const busy = await g.client.listBusy('c', new Date('2026-12-01T00:00:00Z'), new Date('2026-12-31T00:00:00Z'))
    assert.equal(busy.length, 2)
    assert.match(g.log[1].url, /pageToken=p2/)
  })
})

describe('sincronización de una cita', () => {
  function world(over: { calendarId?: string | null; eventId?: string | null; status?: string } = {}) {
    const row = { id: 'ap1', organization_id: 'o1', customer_name: 'Ana', customer_contact: null, service: 'Examen', start_at: '2026-12-02T21:00:00Z', end_at: '2026-12-02T21:30:00Z', status: over.status ?? 'pending', google_event_id: over.eventId ?? null }
    const saved: Record<string, unknown>[] = []
    const store: SyncStore = {
      load: async () => ({ appt: row, calendarId: over.calendarId === undefined ? 'cal' : over.calendarId, timeZone: 'America/El_Salvador' }),
      save: async (_id, p) => { saved.push(p) },
    }
    return { store, saved }
  }
  const calls: string[] = []
  const client = (o: { patchFails?: number; insertFails?: boolean } = {}) => ({
    insertEvent: async () => { calls.push('insert'); if (o.insertFails) throw new GoogleError('boom', 500); return 'ev9' },
    patchEvent: async () => { calls.push('patch'); if (o.patchFails) throw new GoogleError('gone', o.patchFails) },
    deleteEvent: async () => { calls.push('delete') },
    listBusy: async () => [], check: async () => {},
  })

  test('sin credenciales o sin calendario no hace nada', async () => {
    assert.equal(await syncAppointment({ store: world().store, client: null }, 'ap1'), 'skipped')
    assert.equal(await syncAppointment({ store: world({ calendarId: null }).store, client: client() }, 'ap1'), 'skipped')
  })
  test('crea el evento y guarda su id', async () => {
    calls.length = 0
    const w = world()
    assert.equal(await syncAppointment({ store: w.store, client: client() }, 'ap1'), 'created')
    assert.deepEqual(w.saved[0], { google_event_id: 'ev9', google_sync_error: null })
  })
  test('actualiza si ya existe; si el dueño lo borró (404) lo vuelve a crear', async () => {
    calls.length = 0
    assert.equal(await syncAppointment({ store: world({ eventId: 'ev1' }).store, client: client() }, 'ap1'), 'updated')
    assert.equal(await syncAppointment({ store: world({ eventId: 'ev1' }).store, client: client({ patchFails: 404 }) }, 'ap1'), 'created')
    assert.deepEqual(calls, ['patch', 'patch', 'insert'])
  })
  test('cancelada: borra el evento; sin evento no hace nada', async () => {
    calls.length = 0
    const w = world({ status: 'cancelled', eventId: 'ev1' })
    assert.equal(await syncAppointment({ store: w.store, client: client() }, 'ap1'), 'deleted')
    assert.deepEqual(w.saved[0], { google_event_id: null, google_sync_error: null })
    assert.equal(await syncAppointment({ store: world({ status: 'cancelled' }).store, client: client() }, 'ap1'), 'skipped')
  })
  test('si Google falla anota el error y NO lanza', async () => {
    const w = world()
    assert.equal(await syncAppointment({ store: w.store, client: client({ insertFails: true }) }, 'ap1'), 'failed')
    assert.equal(w.saved[0].google_sync_error, 'boom')
  })
})
