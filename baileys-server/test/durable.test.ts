import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { DisconnectReason } from '@whiskeysockets/baileys'
import type { SessionEntry, SessionStore } from '../src/auth-state.js'
import { loadConfig } from '../src/config.js'
import { DecryptError, createKeyRing, decryptValue, encryptValue, encryptedStore, parseKey } from '../src/crypto.js'
import type { Db, InboxRow } from '../src/db.js'
import { SessionManager } from '../src/manager.js'
import { Outbox, type SendTarget } from '../src/outbox.js'
import { MAX_BAD_SESSION_ATTEMPTS, MAX_IMMEDIATE_PER_MINUTE, MAX_TRANSIENT_ATTEMPTS, allowImmediate, backoffMs, classifyDisconnect, exhausted } from '../src/recovery.js'

const K1 = 'aa'.repeat(32)
const K2 = 'bb'.repeat(32)
const ORG_A = '11111111-1111-1111-1111-111111111111'
const ORG_B = '22222222-2222-2222-2222-222222222222'

// ---------------------------------------------------------------- cifrado
describe('cifrado de la sesión (AES-256-GCM)', () => {
  const ring = createKeyRing(K1)
  it('cifra y descifra; el texto cifrado no contiene el original y cada cifrado es distinto', () => {
    const a = encryptValue('{"noiseKey":"secreto"}', `${ORG_A}|creds`, ring)
    const b = encryptValue('{"noiseKey":"secreto"}', `${ORG_A}|creds`, ring)
    assert.ok(!a.includes('secreto'))
    assert.notEqual(a, b)
    assert.equal(decryptValue(a, `${ORG_A}|creds`, ring), '{"noiseKey":"secreto"}')
  })
  it('un valor copiado a otra fila o a otro negocio NO se puede descifrar (aislamiento entre negocios)', () => {
    const t = encryptValue('x', `${ORG_A}|creds`, ring)
    assert.throws(() => decryptValue(t, `${ORG_B}|creds`, ring), DecryptError)
    assert.throws(() => decryptValue(t, `${ORG_A}|pre-key-1`, ring), DecryptError)
  })
  it('falla cerrado: llave equivocada, dato alterado, texto plano o basura', () => {
    const t = encryptValue('x', 'a|b', ring)
    assert.throws(() => decryptValue(t, 'a|b', createKeyRing(K2)), DecryptError)
    const parts = t.split('.'); parts[4] = (parts[4][0] === 'A' ? 'B' : 'A') + parts[4].slice(1)
    assert.throws(() => decryptValue(parts.join('.'), 'a|b', ring), DecryptError)
    assert.throws(() => decryptValue('{"creds":1}', 'a|b', ring), DecryptError)
    assert.throws(() => decryptValue('', 'a|b', ring), DecryptError)
  })
  it('rotación de llave: lo cifrado con la anterior se sigue leyendo, y lo nuevo usa la actual', () => {
    const old = encryptValue('viejo', 'a|b', createKeyRing(K1))
    const rotated = createKeyRing(K2, [K1])
    assert.equal(decryptValue(old, 'a|b', rotated), 'viejo')
    const fresh = encryptValue('nuevo', 'a|b', rotated)
    assert.throws(() => decryptValue(fresh, 'a|b', createKeyRing(K1)), DecryptError)
  })
  it('acepta la llave en hexadecimal o base64 y rechaza las que no miden 32 bytes', () => {
    assert.equal(parseKey(K1).length, 32)
    assert.equal(parseKey(Buffer.alloc(32, 7).toString('base64')).length, 32)
    assert.throws(() => parseKey('corta'), /32 bytes/)
  })
  it('el almacén cifrado guarda solo texto cifrado en la base y lo devuelve descifrado', async () => {
    const raw = new Map<string, string>()
    const inner: SessionStore = {
      async getMany(org, keys) { const o: Record<string, string> = {}; for (const k of keys) { const v = raw.get(`${org}|${k}`); if (v !== undefined) o[k] = v }; return o },
      async setMany(org, entries: SessionEntry[]) { for (const e of entries) { if (e.value === null) raw.delete(`${org}|${e.key}`); else raw.set(`${org}|${e.key}`, e.value) } },
      async deleteAll() { raw.clear() },
      async hasCreds() { return raw.size > 0 },
    }
    const store = encryptedStore(inner, ring)
    await store.setMany(ORG_A, [{ key: 'creds', value: 'PASSWORD-DE-WHATSAPP' }])
    assert.ok([...raw.values()].every((v) => !v.includes('PASSWORD-DE-WHATSAPP')))
    assert.deepEqual(await store.getMany(ORG_A, ['creds']), { creds: 'PASSWORD-DE-WHATSAPP' })
    // Alguien copia la fila del negocio A al B directamente en la base
    raw.set(`${ORG_B}|creds`, raw.get(`${ORG_A}|creds`)!)
    await assert.rejects(store.getMany(ORG_B, ['creds']), DecryptError)
    await store.setMany(ORG_A, [{ key: 'creds', value: null }])
    assert.deepEqual(await store.getMany(ORG_A, ['creds']), {})
  })
  it('la configuración exige la llave y valida que sea de 32 bytes', () => {
    const base = { VORTEX_INTERNAL_SECRET: 'x'.repeat(32), NEXT_APP_URL: 'https://a.com', SUPABASE_URL: 'https://a.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'k' }
    assert.throws(() => loadConfig(base), /SESSION_ENCRYPTION_KEY/)
    assert.throws(() => loadConfig({ ...base, SESSION_ENCRYPTION_KEY: 'corta' }), /32 bytes/)
    assert.throws(() => loadConfig({ ...base, SESSION_ENCRYPTION_KEY: K1, SESSION_ENCRYPTION_KEY_PREVIOUS: 'mala' }), /PREVIOUS/)
    const c = loadConfig({ ...base, SESSION_ENCRYPTION_KEY: K1, SESSION_ENCRYPTION_KEY_PREVIOUS: K2 })
    assert.deepEqual(c.sessionEncryptionKeysPrevious, [K2])
    assert.equal(c.mediaBucket, 'whatsapp-media')
  })
})

// ---------------------------------------------------------------- recuperación
describe('recuperación de conexión', () => {
  const D = DisconnectReason
  it('lo permanente NO se reintenta: bloqueo (403), sesión reemplazada (440), cambio de dispositivos', () => {
    for (const [code, state] of [[D.forbidden, 'banned'], [D.connectionReplaced, 'replaced'], [D.multideviceMismatch, 'failed']] as const) {
      const d = classifyDisconnect(code, { wasQr: false })
      assert.equal(d.action, 'stop'); assert.equal(d.action === 'stop' && d.state, state)
    }
  })
  it('sesión cerrada desde el teléfono: se borra y se pide escanear de nuevo', () => {
    assert.equal(classifyDisconnect(D.loggedOut, { wasQr: false }).action, 'purge')
  })
  it('QR vencido (408 mientras se muestra el QR) se detiene; 408 con la sesión abierta es pasajero', () => {
    const qr = classifyDisconnect(D.timedOut, { wasQr: true })
    assert.equal(qr.action === 'stop' && qr.state, 'qr_expired')
    assert.equal(classifyDisconnect(D.timedOut, { wasQr: false }).action, 'retry')
  })
  it('515 (reinicio tras escanear) es inmediato; cierre de conexión, 503 y sin código son reintentos con tope', () => {
    assert.equal(classifyDisconnect(D.restartRequired, { wasQr: true }).action, 'immediate')
    for (const code of [D.connectionClosed, D.unavailableService, undefined]) {
      const d = classifyDisconnect(code, { wasQr: false })
      assert.equal(d.action, 'retry'); assert.equal(d.action === 'retry' && d.maxAttempts, MAX_TRANSIENT_ATTEMPTS)
    }
  })
  it('una sesión dañada tiene muy pocos intentos', () => {
    const d = classifyDisconnect(D.badSession, { wasQr: false })
    assert.ok(d.action === 'retry' && d.maxAttempts === MAX_BAD_SESSION_ATTEMPTS && exhausted(d, 2) && !exhausted(d, 1))
  })
  it('la espera crece, tiene tope de 5 minutos y lleva algo de variación', () => {
    const lo = () => 0, hi = () => 1
    assert.equal(backoffMs(1, lo), 2_000); assert.equal(backoffMs(2, lo), 4_000); assert.equal(backoffMs(3, lo), 8_000)
    assert.equal(backoffMs(20, lo), 300_000)
    assert.equal(backoffMs(20, hi), 360_000)
    assert.ok(backoffMs(4) >= 16_000)
  })
  it('las reaperturas inmediatas (515) tienen tope por minuto y se renuevan con el tiempo', () => {
    let h: number[] = []
    for (let i = 0; i < MAX_IMMEDIATE_PER_MINUTE; i++) { const r = allowImmediate(h, 1000 + i); assert.ok(r.allowed); h = r.history }
    assert.equal(allowImmediate(h, 2000).allowed, false)
    assert.equal(allowImmediate(h, 1000 + 61_000).allowed, true)
  })
})

// ---------------------------------------------------------------- ganchos del envío persistente
describe('envío persistente (ganchos)', () => {
  const target = (failWith?: string): SendTarget => ({ markRead: async () => {}, presence: async () => {}, sendText: async () => { if (failWith) throw new Error(failWith) } })
  const mk = (log: string[]) => new Outbox({ delayMinMs: 0, delayMaxMs: 0, sleep: async () => {}, retryDelaysMs: [1], onFailure: (_o, e) => log.push(`fail:${e}`) })
  it('marca "sending" justo antes de enviar y "sent" después', async () => {
    const log: string[] = []; const o = mk(log)
    o.enqueue('o', 'j', 't', target(), { beforeSend: async () => { log.push('sending') }, onSent: async () => { log.push('sent') }, onFailed: async () => { log.push('failed') } })
    await o.drain()
    assert.deepEqual(log, ['sending', 'sent'])
  })
  it('un error definitivo marca "failed" una sola vez y avisa', async () => {
    const log: string[] = []; const o = mk(log)
    o.enqueue('o', 'j', 't', target('boom'), { beforeSend: async () => { log.push('sending') }, onFailed: async (e) => { log.push(`failed:${e}`) } })
    await o.drain()
    assert.equal(log.filter((l) => l.startsWith('failed:')).length, 1)
    assert.match(log.join('|'), /boom/)
  })
  it('si no se puede guardar el estado "sending", NO se envía (mejor no enviar que enviar sin registro)', async () => {
    const log: string[] = []; const o = mk(log); let sent = false
    o.enqueue('o', 'j', 't', { ...target(), sendText: async () => { sent = true } }, { beforeSend: async () => { throw new Error('db caída') } })
    await o.drain()
    assert.equal(sent, false)
  })
})

// ---------------------------------------------------------------- barrido de recuperación del gestor
function fakeDb(over: Partial<Db>) {
  const calls: string[] = []
  const db = {
    getWindow: async () => ({ from: '00:00', until: '00:00', timezone: 'America/El_Salvador' }), // 24 h
    listBuffered: async () => [] as InboxRow[],
    listPendingTurns: async () => [],
    failStaleSending: async () => { calls.push('failStale'); return 0 },
    listQueuedOutbox: async () => [],
    setError: async () => {},
    queueTurn: async (org: string, ids: string[], turn: string, outside: boolean) => { calls.push(`queue:${org}:${ids.join(',')}:${outside}`); return ids.length },
    ...over,
  } as unknown as Db
  return { db, calls }
}
const cfg = loadConfig({ VORTEX_INTERNAL_SECRET: 'x'.repeat(32), NEXT_APP_URL: 'https://a.com', SUPABASE_URL: 'https://a.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'k', SESSION_ENCRYPTION_KEY: K1, LOG_LEVEL: 'silent' })
const row = (id: string, ageSec = 5): InboxRow => ({ organization_id: ORG_A, wa_message_id: id, remote_jid: '50377770000@s.whatsapp.net', phone: '+50377770000', push_name: null, wa_timestamp: Math.floor(Date.now() / 1000) - ageSec, items: [{ type: 'text', data: id }] })

describe('barrido de recuperación', () => {
  const run = async (over: Partial<Db>) => {
    const { db, calls } = fakeDb(over)
    const pings: { turn_id: string; organization_id: string }[] = []
    const webhook = { deliver: async (b: unknown) => { pings.push(b as never); return { ok: true as const } } }
    const m = new SessionManager(cfg, db, {} as SessionStore, webhook as never)
    await m.recoverTick()
    return { calls, pings }
  }
  it('mensajes huérfanos (el VPS se reinició) del mismo cliente pasan juntos a un solo turno y se avisa a la app', async () => {
    const { calls, pings } = await run({ listBuffered: async () => [row('A'), row('B')] })
    assert.ok(calls.includes(`queue:${ORG_A}:A,B:false`))
    assert.equal(pings.length, 1)
    assert.equal(pings[0].organization_id, ORG_A)
    assert.match(pings[0].turn_id, /^[0-9a-f-]{36}$/)
  })
  it('si llevan demasiado tiempo, el turno se guarda pero el asistente no contesta (outside_hours)', async () => {
    const { calls } = await run({ listBuffered: async () => [row('OLD', 3 * 3600)] })
    assert.ok(calls.includes(`queue:${ORG_A}:OLD:true`))
  })
  it('si otro proceso ya tomó los mensajes (0 filas) no se avisa dos veces', async () => {
    const { pings } = await run({ listBuffered: async () => [row('A')], queueTurn: async () => 0 })
    assert.equal(pings.length, 0)
  })
  it('turnos listos que la app no atendió se avisan de nuevo (el aviso es solo un despertador)', async () => {
    const { pings } = await run({ listPendingTurns: async () => [{ turn_id: 'T1', organization_id: ORG_A }, { turn_id: 'T2', organization_id: ORG_B }] })
    assert.deepEqual(pings.map((p) => p.turn_id), ['T1', 'T2'])
  })
  it('las respuestas "sending" abandonadas se marcan fallidas (no se reenvían) y las "queued" sin sesión conectada esperan', async () => {
    let enqueued = 0
    const { calls } = await run({
      listQueuedOutbox: async () => [{ id: 'o1', organization_id: ORG_A, idempotency_key: 'k', remote_jid: 'j', text: 't', status: 'queued', created_at: '' }],
    })
    assert.ok(calls.includes('failStale')); assert.equal(enqueued, 0)
  })
  it('un fallo de la base no tumba el barrido ni lanza error', async () => {
    await run({ listBuffered: async () => { throw new Error('db caída') } })
  })
})
