import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { BufferJSON, initAuthCreds } from '@whiskeysockets/baileys'
import type { WAMessage } from '@whiskeysockets/baileys'
import { CREDS_KEY, useSupabaseAuthState, type SessionEntry, type SessionStore } from '../src/auth-state.js'
import { MessageBuffer } from '../src/buffer.js'
import { loadConfig } from '../src/config.js'
import { isWithinWindow } from '../src/hours.js'
import { INLINE_MEDIA_BYTES, MAX_MEDIA_BYTES, MAX_MEDIA_PER_TURN, MAX_TURN_MEDIA_BYTES, budgetOf, classify, shouldDownload, toBufferItems } from '../src/inbound.js'
import { Outbox, type SendTarget } from '../src/outbox.js'
import { createWebhookClient, isAuthorized, type TurnRef } from '../src/webhook.js'
import { normalizeJid } from '../src/http.js'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

// ---------------------------------------------------------------- configuración
describe('configuración', () => {
  const ok = { VORTEX_INTERNAL_SECRET: 'x'.repeat(32), NEXT_APP_URL: 'https://app.example.com/', SUPABASE_URL: 'https://abc.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'k', SESSION_ENCRYPTION_KEY: 'ab'.repeat(32) }
  it('usa 15 s de espera y 5–12 s de retraso por defecto, y quita la "/" final de la URL', () => {
    const c = loadConfig(ok)
    assert.equal(c.debounceMs, 15_000)
    assert.equal(c.sendDelayMinMs, 5_000)
    assert.equal(c.sendDelayMaxMs, 12_000)
    assert.equal(c.nextAppUrl, 'https://app.example.com')
  })
  it('informa TODOS los problemas a la vez y exige un secreto largo', () => {
    assert.throws(() => loadConfig({ VORTEX_INTERNAL_SECRET: 'corto', DEBOUNCE_MS: 'abc' }), (e: Error) => /VORTEX_INTERNAL_SECRET/.test(e.message) && /NEXT_APP_URL/.test(e.message) && /SUPABASE_URL/.test(e.message) && /DEBOUNCE_MS/.test(e.message))
  })
  it('rechaza una espera máxima menor que la espera normal', () => {
    assert.throws(() => loadConfig({ ...ok, DEBOUNCE_MS: '20000', MAX_BUFFER_WAIT_MS: '10000' }), /MAX_BUFFER_WAIT_MS/)
  })
})

// ---------------------------------------------------------------- horario
describe('horario de atención', () => {
  const w = { from: '08:00', until: '21:00', timezone: 'America/El_Salvador' } // UTC-6 todo el año
  it('respeta la zona horaria: 15:00 UTC = 09:00 en El Salvador (dentro); 03:00 UTC = 21:00 (fuera, el fin es exclusivo)', () => {
    assert.equal(isWithinWindow(new Date('2026-11-25T15:00:00Z'), w), true)
    assert.equal(isWithinWindow(new Date('2026-11-26T03:00:00Z'), w), false)
    assert.equal(isWithinWindow(new Date('2026-11-25T13:59:00Z'), w), false) // 07:59
    assert.equal(isWithinWindow(new Date('2026-11-25T14:00:00Z'), w), true) // 08:00
  })
  it('admite ventanas que cruzan la medianoche y formato HH:MM:SS de PostgreSQL', () => {
    const night = { from: '20:00:00', until: '06:00:00', timezone: 'America/El_Salvador' }
    assert.equal(isWithinWindow(new Date('2026-11-26T04:00:00Z'), night), true) // 22:00
    assert.equal(isWithinWindow(new Date('2026-11-25T18:00:00Z'), night), false) // 12:00
  })
  it('inicio = fin significa 24 horas', () => {
    assert.equal(isWithinWindow(new Date('2026-11-26T09:00:00Z'), { from: '00:00', until: '00:00', timezone: 'America/El_Salvador' }), true)
  })
  it('un dato inválido no bloquea la atención: usa el horario por defecto', () => {
    assert.equal(isWithinWindow(new Date('2026-11-25T18:00:00Z'), { from: 'x', until: 'y', timezone: 'No/Existe' }), true) // 12:00 en El Salvador
  })
})

// ---------------------------------------------------------------- buffer de espera
describe('buffer de mensajes entrantes', () => {
  it('junta mensajes seguidos y entrega UN solo turno, en orden, tras la espera desde el ÚLTIMO', async () => {
    const turns: string[][] = []
    const b = new MessageBuffer<string>({ debounceMs: 60, maxWaitMs: 1000, onFlush: (_k, items) => { turns.push(items) } })
    b.add('o:a', 'hola'); await sleep(30)
    b.add('o:a', 'quería preguntar'); await sleep(30)
    b.add('o:a', 'cuánto cuesta')
    assert.equal(turns.length, 0, 'sigue esperando mientras el cliente escribe')
    await sleep(110)
    assert.deepEqual(turns, [['hola', 'quería preguntar', 'cuánto cuesta']])
  })
  it('cada contacto tiene su propio turno', async () => {
    const turns: Record<string, string[]> = {}
    const b = new MessageBuffer<string>({ debounceMs: 30, maxWaitMs: 500, onFlush: (k, items) => { turns[k] = items } })
    b.add('o1:a', '1'); b.add('o1:b', '2'); b.add('o2:a', '3')
    await sleep(80)
    assert.deepEqual(turns, { 'o1:a': ['1'], 'o1:b': ['2'], 'o2:a': ['3'] })
  })
  it('el tope máximo evita esperar para siempre a quien no deja de escribir', async () => {
    const turns: string[][] = []
    const b = new MessageBuffer<string>({ debounceMs: 50, maxWaitMs: 120, onFlush: (_k, i) => { turns.push(i) } })
    for (let i = 0; i < 8; i++) { b.add('k', String(i)); await sleep(30) }
    await sleep(120)
    assert.ok(turns.length >= 2, 'se entregó en más de un turno')
    assert.equal(turns.flat().length, 8, 'no se perdió ningún mensaje')
  })
  it('flushAll entrega lo pendiente (cierre del servidor) y dropPrefix lo descarta', async () => {
    const turns: string[][] = []
    const b = new MessageBuffer<string>({ debounceMs: 10_000, maxWaitMs: 60_000, onFlush: (_k, i) => { turns.push(i) } })
    b.add('o1:a', 'x'); b.add('o2:a', 'y')
    assert.equal(b.dropPrefix('o2:'), 1)
    await b.flushAll()
    assert.deepEqual(turns, [['x']])
    assert.equal(b.pending, 0)
  })
  it('un error al entregar se informa y no rompe lo siguiente', async () => {
    const errors: string[] = []
    const b = new MessageBuffer<string>({ debounceMs: 10, maxWaitMs: 100, onFlush: () => { throw new Error('boom') }, onError: (k) => errors.push(k) })
    b.add('k', 'a'); await sleep(40)
    assert.deepEqual(errors, ['k'])
  })
  it('con maxItems entrega de inmediato', async () => {
    const turns: string[][] = []
    const b = new MessageBuffer<string>({ debounceMs: 10_000, maxWaitMs: 60_000, maxItems: 3, onFlush: (_k, i) => { turns.push(i) } })
    b.add('k', '1'); b.add('k', '2'); b.add('k', '3')
    await sleep(10)
    assert.deepEqual(turns, [['1', '2', '3']])
  })
})

// ---------------------------------------------------------------- clasificación de mensajes
const msg = (over: Partial<WAMessage> & { message?: WAMessage['message'] }): WAMessage =>
  ({ key: { id: 'ID1', remoteJid: '50377770000@s.whatsapp.net', fromMe: false }, messageTimestamp: 1_800_000_000, pushName: 'María', ...over }) as WAMessage

describe('qué mensajes se atienden', () => {
  it('texto normal y extendido', () => {
    const a = classify(msg({ message: { conversation: 'Hola' } }))
    assert.equal(a.kind, 'message')
    if (a.kind === 'message') {
      assert.deepEqual(a.content, { type: 'text', text: 'Hola' })
      assert.equal(a.phone, '+50377770000')
      assert.equal(a.pushName, 'María')
    }
    const b = classify(msg({ message: { extendedTextMessage: { text: 'con enlace' } } }))
    assert.equal(b.kind === 'message' && b.content.type === 'text' && b.content.text, 'con enlace')
  })
  it('ignora mensajes propios, grupos, estados, canales y listas de difusión', () => {
    assert.equal(classify(msg({ key: { id: 'A', remoteJid: '50377770000@s.whatsapp.net', fromMe: true }, message: { conversation: 'x' } })).kind, 'ignore')
    assert.equal(classify(msg({ key: { id: 'A', remoteJid: '1203630@g.us', fromMe: false }, message: { conversation: 'x' } })).kind, 'ignore')
    assert.equal(classify(msg({ key: { id: 'A', remoteJid: 'status@broadcast', fromMe: false }, message: { conversation: 'x' } })).kind, 'ignore')
    assert.equal(classify(msg({ key: { id: 'A', remoteJid: '123@newsletter', fromMe: false }, message: { conversation: 'x' } })).kind, 'ignore')
    assert.equal(classify(msg({ key: { id: 'A', remoteJid: '123@broadcast', fromMe: false }, message: { conversation: 'x' } })).kind, 'ignore')
  })
  it('ignora reacciones, mensajes sin contenido y texto vacío', () => {
    assert.equal(classify(msg({ message: { reactionMessage: { text: '👍' } } })).kind, 'ignore')
    assert.equal(classify(msg({ message: null })).kind, 'ignore')
    assert.equal(classify(msg({ message: { conversation: '   ' } })).kind, 'ignore')
  })
  it('audio e imagen: guarda tipo, formato y peso declarado; la imagen conserva su texto', () => {
    const a = classify(msg({ message: { audioMessage: { mimetype: 'audio/ogg; codecs=opus', fileLength: 40_000 as never, ptt: true } } }))
    assert.deepEqual(a.kind === 'message' && a.content, { type: 'audio', mimeType: 'audio/ogg; codecs=opus', bytes: 40_000 })
    const i = classify(msg({ message: { imageMessage: { mimetype: 'image/jpeg', caption: '¿Tienen este modelo?', fileLength: 90_000 as never } } }))
    assert.deepEqual(i.kind === 'message' && i.content, { type: 'image', caption: '¿Tienen este modelo?', mimeType: 'image/jpeg', bytes: 90_000 })
  })
  it('abre los mensajes temporales (envueltos) para ver su contenido real', () => {
    const c = classify(msg({ message: { ephemeralMessage: { message: { conversation: 'temporal' } } } }))
    assert.equal(c.kind === 'message' && c.content.type === 'text' && c.content.text, 'temporal')
  })
  it('video, documento, sticker, ubicación: se marcan como no soportados (el asistente lo explica)', () => {
    const v = classify(msg({ message: { videoMessage: {} } }))
    assert.deepEqual(v.kind === 'message' && v.content, { type: 'unsupported', label: 'un video' })
    const d = classify(msg({ message: { stickerMessage: {} } }))
    assert.deepEqual(d.kind === 'message' && d.content, { type: 'unsupported', label: 'un sticker' })
  })
  it('direcciones @lid: se contesta a la LID y el teléfono sale de remoteJidAlt; sin él queda null (nunca se inventa)', () => {
    const withAlt = classify(msg({ key: { id: 'L1', remoteJid: '99887766554433@lid', remoteJidAlt: '50377770000@s.whatsapp.net', fromMe: false }, message: { conversation: 'hola' } }))
    assert.equal(withAlt.kind === 'message' && withAlt.jid, '99887766554433@lid')
    assert.equal(withAlt.kind === 'message' && withAlt.phone, '+50377770000')
    const noAlt = classify(msg({ key: { id: 'L2', remoteJid: '99887766554433@lid', fromMe: false }, message: { conversation: 'hola' } }))
    assert.equal(noAlt.kind === 'message' && noAlt.phone, null)
  })
  it('quita el sufijo de dispositivo del teléfono', () => {
    const c = classify(msg({ key: { id: 'D1', remoteJid: '50377770000:12@s.whatsapp.net', fromMe: false }, message: { conversation: 'hola' } }))
    assert.equal(c.kind === 'message' && c.jid, '50377770000@s.whatsapp.net')
  })
})

describe('archivos del turno', () => {
  const audio = { type: 'audio' as const, mimeType: 'audio/ogg; codecs=opus', bytes: 100 }
  const image = { type: 'image' as const, caption: null, mimeType: 'image/jpeg', bytes: 100 }
  it('un audio entra en base64 con su formato', async () => {
    const items = await toBufferItems(audio, Buffer.from('abc'), { mediaCount: 0, mediaBytes: 0 })
    assert.deepEqual(items, [{ type: 'audio', data: Buffer.from('abc').toString('base64'), mimeType: 'audio/ogg; codecs=opus' }])
  })
  it('la imagen con texto manda el texto aparte', async () => {
    const items = await toBufferItems({ ...image, caption: 'este' }, Buffer.from('x'), { mediaCount: 0, mediaBytes: 0 })
    assert.deepEqual(items.map((i) => i.type), ['text', 'image'])
  })
  it('lo demasiado pesado, lo que falló al descargar y lo que excede el cupo se reemplaza por una nota (no se ignora en silencio)', async () => {
    const budget = { mediaCount: 0, mediaBytes: 0 }
    const big = await toBufferItems(audio, Buffer.alloc(MAX_MEDIA_BYTES + 1), budget)
    assert.equal(big[0].type, 'text'); assert.match(big[0].data, /demasiado pesada/)
    assert.match((await toBufferItems(image, 'too_big', budget))[0].data, /demasiado pesada/)
    assert.match((await toBufferItems(image, null, budget))[0].data, /no se pudo descargar/)
    assert.equal(budget.mediaCount, 0, 'lo rechazado no gasta cupo')
    const full = { mediaCount: MAX_MEDIA_PER_TURN, mediaBytes: 0 }
    assert.match((await toBufferItems(image, Buffer.from('x'), full))[0].data, /más archivos/)
    assert.match((await toBufferItems(image, Buffer.alloc(1000), { mediaCount: 0, mediaBytes: MAX_TURN_MEDIA_BYTES }))[0].data, /demasiado pesada/)
  })
  it('no descarga lo que ya declara ser demasiado grande', async () => {
    assert.equal(shouldDownload(500_000), true)
    assert.equal(shouldDownload(null), true)
    assert.equal(shouldDownload(MAX_MEDIA_BYTES + 1), false)
    assert.equal(shouldDownload(5 * 1024 * 1024), true, 'hasta 10 MB sí (van a Storage)')
  })
  it('un archivo de más de 2 MB NO viaja en base64: se sube a Storage y queda solo su ruta', async () => {
    const big = Buffer.alloc(INLINE_MEDIA_BYTES + 1)
    const uploads: string[] = []
    const budget = { mediaCount: 0, mediaBytes: 0 }
    const items = await toBufferItems(audio, big, budget, async (buf, mime) => { uploads.push(`${buf.length}:${mime}`); return 'org/abc.ogg' })
    assert.deepEqual(items, [{ type: 'audio', data: '', mimeType: 'audio/ogg; codecs=opus', storage_path: 'org/abc.ogg', bytes: big.length }])
    assert.equal(uploads.length, 1)
    assert.equal(budget.mediaBytes, big.length)
  })
  it('si Storage falla (o no hay subidor) el archivo pesado se reemplaza por una nota, no se pierde el turno', async () => {
    const big = Buffer.alloc(INLINE_MEDIA_BYTES + 1)
    assert.match((await toBufferItems(audio, big, { mediaCount: 0, mediaBytes: 0 }, async () => null))[0].data, /no se pudo descargar/)
    assert.match((await toBufferItems(audio, big, { mediaCount: 0, mediaBytes: 0 }, async () => { throw new Error('x') }))[0].data, /no se pudo descargar/)
    assert.match((await toBufferItems(audio, big, { mediaCount: 0, mediaBytes: 0 }))[0].data, /no se pudo descargar/)
  })
  it('un archivo de hasta 2 MB sigue entrando en base64 sin tocar Storage', async () => {
    let called = false
    const items = await toBufferItems(image, Buffer.alloc(INLINE_MEDIA_BYTES), { mediaCount: 0, mediaBytes: 0 }, async () => { called = true; return 'x' })
    assert.equal(items[0].storage_path, undefined)
    assert.equal(called, false)
  })
  it('budgetOf cuenta archivos y bytes originales de lo acumulado', async () => {
    const b = budgetOf([{ type: 'text', data: 'hola' }, { type: 'audio', data: Buffer.alloc(300).toString('base64'), mimeType: 'audio/ogg' }])
    assert.equal(b.mediaCount, 1)
    assert.ok(Math.abs(b.mediaBytes - 300) <= 2)
    assert.equal(budgetOf([{ type: 'audio', data: '', storage_path: 'o/a.ogg', bytes: 5_000_000 }]).mediaBytes, 5_000_000, 'los archivos de Storage cuentan por su peso real')
  })
})

// ---------------------------------------------------------------- cola de envío humana
function fakeTarget(log: string[], failSend?: () => string | null): SendTarget {
  return {
    markRead: async (j) => { log.push(`read ${j}`) },
    presence: async (s, j) => { log.push(`${s} ${j}`) },
    sendText: async (j, t) => { const e = failSend?.(); if (e) throw new Error(e); log.push(`send ${j} ${t}`) },
  }
}

describe('envío con comportamiento humano', () => {
  it('lee, "escribe...", espera un tiempo aleatorio entre 5 y 12 s, envía y quita "escribiendo"', async () => {
    const log: string[] = []; const waits: number[] = []
    const o = new Outbox({ delayMinMs: 5000, delayMaxMs: 12000, random: () => 0.5, sleep: async (ms) => { waits.push(ms) }, onFailure: () => assert.fail('no debía fallar') })
    o.enqueue('org', 'j@s.whatsapp.net', 'hola', fakeTarget(log))
    await o.drain()
    assert.deepEqual(log, ['read j@s.whatsapp.net', 'composing j@s.whatsapp.net', 'send j@s.whatsapp.net hola', 'paused j@s.whatsapp.net'])
    assert.deepEqual(waits, [8500])
  })
  it('el retraso siempre cae dentro del rango', () => {
    const o = new Outbox({ delayMinMs: 5000, delayMaxMs: 12000, onFailure: () => {} })
    for (let i = 0; i < 500; i++) { const d = o.delay(); assert.ok(d >= 5000 && d <= 12000) }
  })
  it('las respuestas de un negocio salen una tras otra, en orden', async () => {
    const log: string[] = []
    const o = new Outbox({ delayMinMs: 0, delayMaxMs: 0, sleep: async () => { await sleep(5) }, onFailure: () => {} })
    const t = fakeTarget(log)
    o.enqueue('org', 'a@s.whatsapp.net', '1', t); o.enqueue('org', 'b@s.whatsapp.net', '2', t); o.enqueue('org', 'a@s.whatsapp.net', '3', t)
    await o.drain()
    assert.deepEqual(log.filter((l) => l.startsWith('send')), ['send a@s.whatsapp.net 1', 'send b@s.whatsapp.net 2', 'send a@s.whatsapp.net 3'])
  })
  it('si la protección anti-ban frena el envío, reintenta; si luego sale, no hay error', async () => {
    const log: string[] = []; let n = 0
    const o = new Outbox({ delayMinMs: 0, delayMaxMs: 0, retryDelaysMs: [1, 1], sleep: async () => {}, onFailure: () => assert.fail('no debía fallar') })
    o.enqueue('org', 'j@s.whatsapp.net', 'x', fakeTarget(log, () => (++n < 3 ? '[baileys-antiban] Message blocked: Warm-up limit' : null)))
    await o.drain()
    assert.equal(log.filter((l) => l.startsWith('send')).length, 1)
  })
  it('un error que no es temporal no se reintenta y queda anotado para el panel', async () => {
    const errors: string[] = []; let tries = 0
    const o = new Outbox({ delayMinMs: 0, delayMaxMs: 0, sleep: async () => {}, onFailure: (_o, e) => errors.push(e) })
    o.enqueue('org', 'j@s.whatsapp.net', 'x', fakeTarget([], () => { tries++; return 'Connection Closed' }))
    await o.drain()
    assert.equal(tries, 1)
    assert.match(errors[0], /No se pudo enviar la respuesta: Connection Closed/)
  })
  it('si la sesión se está reconectando, espera y reintenta', async () => {
    let n = 0
    const o = new Outbox({ delayMinMs: 0, delayMaxMs: 0, retryDelaysMs: [1, 1], sleep: async () => {}, onFailure: () => assert.fail('no debía fallar') })
    const log: string[] = []
    o.enqueue('org', 'j@s.whatsapp.net', 'x', { ...fakeTarget(log), presence: async () => { if (++n === 1) throw new Error('x') }, sendText: async () => { if (n < 3) { n++; throw new Error('La sesión de WhatsApp no está conectada (reconectando)') } } })
    await o.drain()
  })
})

// ---------------------------------------------------------------- Next.js ↔ servidor
const payload: TurnRef = { turn_id: '22222222-2222-2222-2222-222222222222', organization_id: '11111111-1111-1111-1111-111111111111' }

describe('entrega a Next.js', () => {
  const res = (status: number) => new Response('{}', { status })
  it('envía el secreto en Authorization: Bearer y el turno completo', async () => {
    let seen: { url: string; auth: string | null; body: unknown } | null = null
    const c = createWebhookClient({ url: 'https://app/api/webhooks/whatsapp', secret: 's3cret', fetchImpl: (async (url: string, init: RequestInit) => { seen = { url, auth: new Headers(init.headers).get('authorization'), body: JSON.parse(String(init.body)) }; return res(200) }) as never })
    assert.deepEqual(await c.deliver(payload), { ok: true })
    assert.equal(seen!.auth, 'Bearer s3cret'); assert.equal(seen!.url, 'https://app/api/webhooks/whatsapp'); assert.deepEqual(seen!.body, payload)
  })
  it('reintenta ante 5xx y errores de red, y se detiene al lograrlo', async () => {
    let n = 0
    const c = createWebhookClient({ url: 'u', secret: 's', retryDelaysMs: [1, 1, 1], sleep: async () => {}, fetchImpl: (async () => { n++; if (n === 1) throw new Error('net'); return n === 2 ? res(502) : res(200) }) as never })
    assert.deepEqual(await c.deliver(payload), { ok: true }); assert.equal(n, 3)
  })
  it('no reintenta un 401: el secreto no coincide y avisa cuál es el problema', async () => {
    let n = 0
    const c = createWebhookClient({ url: 'u', secret: 's', retryDelaysMs: [1, 1], sleep: async () => {}, fetchImpl: (async () => { n++; return res(401) }) as never })
    const r = await c.deliver(payload)
    assert.equal(n, 1); assert.equal(r.ok, false); assert.match(!r.ok ? r.error : '', /VORTEX_INTERNAL_SECRET/)
  })
  it('tras agotar los reintentos devuelve el error', async () => {
    const c = createWebhookClient({ url: 'u', secret: 's', retryDelaysMs: [1], sleep: async () => {}, fetchImpl: (async () => res(500)) as never })
    assert.equal((await c.deliver(payload)).ok, false)
  })
})

describe('seguridad entre servicios', () => {
  it('solo acepta exactamente "Bearer <secreto>"', () => {
    assert.equal(isAuthorized('Bearer abc', 'abc'), true)
    for (const bad of [undefined, '', 'abc', 'Bearer abd', 'bearer abc', 'Bearer abc ', 'Bearer ']) assert.equal(isAuthorized(bad, 'abc'), false)
    assert.equal(isAuthorized('Bearer ', ''), false, 'sin secreto configurado nunca autoriza')
  })
  it('solo se contesta a personas: nada de grupos, listas ni destinos raros', () => {
    assert.equal(normalizeJid('50377770000@s.whatsapp.net'), '50377770000@s.whatsapp.net')
    assert.equal(normalizeJid('99887766554433@lid'), '99887766554433@lid')
    assert.equal(normalizeJid('+503 7777-0000'), null, 'con espacios y guiones no es un número limpio')
    assert.equal(normalizeJid('+50377770000'), '50377770000@s.whatsapp.net')
    for (const bad of ['1203630@g.us', 'status@broadcast', '123@newsletter', 'x@s.whatsapp.net', '', null, 5, '../etc']) assert.equal(normalizeJid(bad), null)
  })
})

// ---------------------------------------------------------------- sesiones en base de datos
class MemoryStore implements SessionStore {
  rows = new Map<string, Map<string, string>>()
  private org(id: string) { if (!this.rows.has(id)) this.rows.set(id, new Map()); return this.rows.get(id)! }
  async getMany(orgId: string, keys: string[]) { const o = this.org(orgId); return Object.fromEntries(keys.filter((k) => o.has(k)).map((k) => [k, o.get(k)!])) }
  async setMany(orgId: string, entries: SessionEntry[]) { const o = this.org(orgId); for (const e of entries) e.value === null ? o.delete(e.key) : o.set(e.key, e.value) }
  async deleteAll(orgId: string) { this.rows.delete(orgId) }
  async hasCreds(orgId: string) { return this.org(orgId).has(CREDS_KEY) }
}

describe('sesión de WhatsApp guardada en la base (no en disco)', () => {
  it('la primera vez crea credenciales nuevas y al guardarlas sobreviven a un "reinicio"', async () => {
    const store = new MemoryStore()
    const a = await useSupabaseAuthState(store, 'org1')
    assert.equal(await store.hasCreds('org1'), false)
    await a.saveCreds()
    assert.equal(await store.hasCreds('org1'), true)
    const b = await useSupabaseAuthState(store, 'org1')
    assert.deepEqual(Buffer.from(b.state.creds.noiseKey.private), Buffer.from(a.state.creds.noiseKey.private), 'los Buffers vuelven a ser Buffers con el mismo contenido')
    assert.equal(b.state.creds.registrationId, a.state.creds.registrationId)
  })
  it('las llaves se guardan, se leen (Buffers intactos) y se borran', async () => {
    const store = new MemoryStore()
    const { state } = await useSupabaseAuthState(store, 'org1')
    const pre = { private: Buffer.from([1, 2, 3]), public: Buffer.from([4, 5, 6]) }
    await state.keys.set({ 'pre-key': { '7': pre } })
    const got = await state.keys.get('pre-key', ['7', '8'])
    assert.deepEqual(Buffer.from(got['7'].private), pre.private)
    assert.equal(got['8'], undefined)
    await state.keys.set({ 'pre-key': { '7': null as never } })
    assert.deepEqual(await state.keys.get('pre-key', ['7']), {})
  })
  it('cada negocio ve solo su sesión', async () => {
    const store = new MemoryStore()
    const a = await useSupabaseAuthState(store, 'org1'); await a.saveCreds()
    await a.state.keys.set({ 'session': { 'x': Buffer.from('secreto') as never } })
    const b = await useSupabaseAuthState(store, 'org2')
    assert.deepEqual(await b.state.keys.get('session', ['x']), {})
    assert.equal(await store.hasCreds('org2'), false)
  })
  it('las escrituras salen en orden: lo último que se guardó es lo que queda', async () => {
    const store = new MemoryStore()
    const slow = new Proxy(store, { get: (t, p, r) => p === 'setMany' ? async (o: string, e: SessionEntry[]) => { await sleep(e[0].key === 'creds' ? 15 : 1); return t.setMany(o, e) } : Reflect.get(t, p, r) })
    const a = await useSupabaseAuthState(slow, 'org1')
    const p1 = a.saveCreds(); (a.state.creds as { registrationId: number }).registrationId = 4242; const p2 = a.saveCreds()
    await Promise.all([p1, p2])
    const restored = JSON.parse((await store.getMany('org1', ['creds'])).creds, BufferJSON.reviver)
    assert.equal(restored.registrationId, 4242)
  })
  it('deleteAll borra la sesión completa del negocio', async () => {
    const store = new MemoryStore()
    const a = await useSupabaseAuthState(store, 'org1'); await a.saveCreds()
    await store.deleteAll('org1')
    assert.equal(await store.hasCreds('org1'), false)
    void initAuthCreds
  })
})
