// WhatsApp (Baileys): cola persistente de turnos, archivos en Storage, proveedor y despertador.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { BaileysProvider, baileysAdapter, isInternalAuthorized } from '../src/lib/channels/baileys'
import { PROVIDER_ADAPTER, adapterIdOf, getAdapter, listAdapters } from '../src/lib/channels/registry'
import {
  LOCK_MS, MAX_ATTEMPTS, TURN_MAX_AGE_MS, buildTurnPayload, decideRetry, isFinalOutcome, isOwnPath, retryDelayMs, type InboxTurnRow,
} from '../src/lib/channels/turns'

const ORG = '11111111-1111-1111-1111-111111111111'
const OTHER = '22222222-2222-2222-2222-222222222222'
const JID = '50377770000@s.whatsapp.net'
const SECRET = 'x'.repeat(40)
const row = (id: string, items: unknown[], o: Partial<InboxTurnRow> = {}): InboxTurnRow => ({
  organization_id: ORG, wa_message_id: id, remote_jid: JID, phone: '+50377770000', push_name: 'María', wa_timestamp: 1_700_000_000,
  items, outside_hours: false, created_at: '2026-11-25T12:00:00.000Z', ...o,
})
const never = async () => { throw new Error('no debía descargar') }

describe('rutas de Storage', () => {
  it('solo se acepta <id del negocio>/<archivo>', () => {
    assert.equal(isOwnPath(ORG, `${ORG}/abc.ogg`), true)
    assert.equal(isOwnPath(ORG, `${OTHER}/abc.ogg`), false, 'archivo de otro negocio')
    assert.equal(isOwnPath(ORG, `${ORG}/../${OTHER}/abc.ogg`), false)
    assert.equal(isOwnPath(ORG, `${ORG}/sub/abc.ogg`), false)
    assert.equal(isOwnPath(ORG, `${ORG}/..`), false)
    assert.equal(isOwnPath(ORG, `${ORG}/`), false)
    assert.equal(isOwnPath(ORG, ORG), false)
    assert.equal(isOwnPath(ORG, undefined), false)
  })
})

describe('reintentos de un turno', () => {
  it('la espera crece y el candado cubre la duración de la función', () => {
    assert.deepEqual([1, 2, 3, 4].map(retryDelayMs), [30_000, 60_000, 120_000, 300_000])
    assert.ok(retryDelayMs(99) <= 900_000)
    assert.ok(LOCK_MS >= 60_000 * 2 - 1, 'el candado debe superar maxDuration (60 s)')
  })
  it('se rinde por demasiados intentos o por ser demasiado viejo; si no, reprograma', () => {
    const now = Date.parse('2026-11-25T12:10:00Z'), created = Date.parse('2026-11-25T12:00:00Z')
    assert.equal(decideRetry(1, created, now).action, 'retry')
    assert.equal(decideRetry(MAX_ATTEMPTS, created, now).action, 'fail')
    assert.equal(decideRetry(1, now - TURN_MAX_AGE_MS - 1, now).action, 'fail')
  })
  it('solo los resultados definitivos cierran el turno; enviar o fallar se reintenta', () => {
    for (const o of ['replied', 'duplicate', 'paused', 'outside_hours', 'quota', 'ai_error', 'inactive', 'unknown_line']) assert.equal(isFinalOutcome(o), true, o)
    for (const o of ['send_failed', 'error']) assert.equal(isFinalOutcome(o), false, o)
  })
})

describe('armado del turno desde la cola', () => {
  it('junta los mensajes en orden; el primero identifica el turno y es estable aunque lleguen filas en otro orden', async () => {
    const a = row('A', [{ type: 'text', data: 'hola' }], { created_at: '2026-11-25T12:00:00.000Z' })
    const b = row('B', [{ type: 'text', data: 'quiero precio' }], { created_at: '2026-11-25T12:00:03.000Z' })
    const p1 = await buildTurnPayload([a, b], never)
    const p2 = await buildTurnPayload([b, a], never)
    assert.deepEqual(p1, p2)
    assert.equal(p1.message_id, 'A')
    assert.deepEqual(p1.message_ids, ['A', 'B'])
    assert.deepEqual(p1.messages.map((m) => m.data), ['hola', 'quiero precio'])
  })
  it('los archivos de hasta 2 MB (base64 en la fila) pasan tal cual', async () => {
    const p = await buildTurnPayload([row('A', [{ type: 'audio', data: 'YWJj', mimeType: 'audio/ogg; codecs=opus' }])], never)
    assert.deepEqual(p.messages, [{ type: 'audio', data: 'YWJj', mimeType: 'audio/ogg; codecs=opus' }])
  })
  it('un archivo de Storage se descarga en el momento y entra como base64', async () => {
    const asked: string[] = []
    const p = await buildTurnPayload([row('A', [{ type: 'audio', data: '', mimeType: 'audio/ogg', storage_path: `${ORG}/n.ogg`, bytes: 3_000_000 }])], async (o, path) => { asked.push(`${o}|${path}`); return Buffer.from('abc') })
    assert.deepEqual(asked, [`${ORG}|${ORG}/n.ogg`])
    assert.deepEqual(p.messages, [{ type: 'audio', data: Buffer.from('abc').toString('base64'), mimeType: 'audio/ogg' }])
  })
  it('una ruta de OTRO negocio nunca se descarga (queda una nota)', async () => {
    const p = await buildTurnPayload([row('A', [{ type: 'image', data: '', mimeType: 'image/jpeg', storage_path: `${OTHER}/secreto.jpg`, bytes: 3_000_000 }])], never)
    assert.equal(p.messages[0].type, 'text')
    assert.match(p.messages[0].data, /no se pudo descargar/)
  })
  it('si Storage falla o el archivo es muy pesado, el turno sigue con una nota en vez de perderse', async () => {
    const f = { type: 'audio', data: '', mimeType: 'audio/ogg', storage_path: `${ORG}/n.ogg`, bytes: 3_000_000 }
    assert.match((await buildTurnPayload([row('A', [f])], async () => null)).messages[0].data, /no se pudo descargar/)
    assert.match((await buildTurnPayload([row('A', [f])], never.bind(null) as never)).messages[0].data, /no se pudo descargar/)
    assert.match((await buildTurnPayload([row('A', [{ ...f, bytes: 11 * 1024 * 1024 }])], never)).messages[0].data, /demasiado pesada/)
    const two = [{ ...f, bytes: 7 * 1024 * 1024 }, { ...f, storage_path: `${ORG}/m.ogg`, bytes: 7 * 1024 * 1024 }]
    const p = await buildTurnPayload([row('A', two)], async () => Buffer.alloc(10))
    assert.equal(p.messages.filter((m) => m.type === 'audio').length, 1, 'el segundo supera el tope del turno (12 MB)')
    assert.match(p.messages[1].data, /demasiado pesada/)
  })
  it('un turno sin nada legible igual se procesa, y la hora y el teléfono salen de las filas', async () => {
    const p = await buildTurnPayload([row('A', [], { phone: null }), row('B', [], { phone: '+50377770000', outside_hours: true, wa_timestamp: 1_700_000_050 })], never)
    assert.equal(p.messages.length, 1)
    assert.equal(p.phone, '+50377770000')
    assert.equal(p.outside_hours, true)
    assert.equal(p.timestamp, 1_700_000_050)
  })
  it('mezclar negocios en un turno es un error', async () => {
    await assert.rejects(buildTurnPayload([row('A', []), row('B', [], { organization_id: OTHER })], never))
  })
  it('el turno armado pasa por BaileysProvider.normalizeIncomingPayload y llega al motor como un solo mensaje con archivos', async () => {
    const payload = await buildTurnPayload([row('A', [{ type: 'text', data: 'mira' }, { type: 'image', data: 'YWJj', mimeType: 'image/jpeg' }]), row('B', [{ type: 'audio', data: 'YWJj', mimeType: 'audio/ogg; codecs=opus' }])], never)
    const [m] = new BaileysProvider().normalizeIncomingPayload(payload)
    assert.equal(m.externalId, 'A')
    assert.equal(m.routeKey, ORG)
    assert.equal(m.from, JID)
    assert.equal(m.phone, '+50377770000')
    assert.equal(m.batched, true)
    assert.equal(m.text, 'mira')
    assert.deepEqual(m.media?.map((x) => `${x.type}:${x.mimeType}`), ['image:image/jpeg', 'audio:audio/ogg'])
  })
})

describe('proveedor Baileys', () => {
  const env = { VORTEX_INTERNAL_SECRET: SECRET, BAILEYS_SERVER_URL: 'https://baileys.example.com/' }
  const capture = () => {
    const calls: { url: string; body: Record<string, unknown>; auth: string }[] = []
    const f = (async (url: string, init: RequestInit) => { calls.push({ url, body: JSON.parse(String(init.body)), auth: (init.headers as Record<string, string>).Authorization }); return new Response('{}', { status: 202 }) }) as typeof fetch
    return { calls, f }
  }
  it('envía con el secreto y la clave de idempotencia', async () => {
    const { calls, f } = capture()
    const r = await new BaileysProvider(env, f).sendText(ORG, JID, 'hola', 'reply:A')
    assert.equal(r.ok, true)
    assert.equal(calls[0].url, 'https://baileys.example.com/api/whatsapp/send')
    assert.equal(calls[0].auth, `Bearer ${SECRET}`)
    assert.deepEqual(calls[0].body, { organization_id: ORG, remote_jid: JID, text: 'hola', idempotency_key: 'reply:A' })
  })
  it('sin clave no la manda (respuestas humanas del panel)', async () => {
    const { calls, f } = capture()
    await new BaileysProvider(env, f).sendText(ORG, JID, 'hola')
    assert.ok(!('idempotency_key' in calls[0].body))
  })
  it('traduce los errores del servidor a mensajes claros', async () => {
    const st = (s: number) => new BaileysProvider(env, (async () => new Response('', { status: s })) as typeof fetch).sendText(ORG, JID, 'x')
    assert.match((await st(409)).error ?? '', /no está conectado/)
    assert.match((await st(401)).error ?? '', /VORTEX_INTERNAL_SECRET/)
    assert.match((await st(503)).error ?? '', /503/)
    assert.equal((await new BaileysProvider({}).sendText(ORG, JID, 'x')).ok, false)
  })
  it('el adaptador pasa la clave y el registro lo tiene primero', async () => {
    const { calls, f } = capture()
    await baileysAdapter.send({ routeKey: ORG, to: JID, text: 'hola', idempotencyKey: 'reply:Z' }, env, f)
    assert.equal(calls[0].body.idempotency_key, 'reply:Z')
    assert.equal(getAdapter('baileys'), baileysAdapter)
  })
  it('los mensajes NO entran por el webhook genérico (solo por la cola persistente)', () => {
    assert.throws(() => baileysAdapter.parse({ method: 'POST', url: '', headers: {}, rawBody: '{}', query: {} }), /whatsapp/)
  })
  it('el secreto se compara completo y en tiempo constante', () => {
    assert.equal(isInternalAuthorized(`Bearer ${SECRET}`, SECRET), true)
    assert.equal(isInternalAuthorized(`Bearer ${SECRET}x`, SECRET), false)
    assert.equal(isInternalAuthorized(undefined, SECRET), false)
    assert.equal(isInternalAuthorized(`Bearer ${SECRET}`, ''), false)
  })
})

import { describeWaState, formatContact } from '../src/lib/channels/wa-status'

describe('estado de la sesión en el panel', () => {
  it('cada estado tiene texto claro y los permanentes piden intervención (no se reintentan solos)', () => {
    for (const st of ['banned', 'replaced', 'failed']) {
      const v = describeWaState(st)
      assert.equal(v.tone, 'bad', st); assert.equal(v.live, false, st); assert.ok(v.hint.length > 10, st)
    }
    assert.equal(describeWaState('connected').tone, 'ok')
    assert.equal(describeWaState('qr').live, true)
    assert.equal(describeWaState('qr_expired').live, false)
    assert.equal(describeWaState(null).label, 'Sin conectar')
  })
  it('al reconectar muestra el intento n de N y cuándo es el próximo', () => {
    const now = Date.parse('2026-11-25T12:00:00Z')
    assert.match(describeWaState('reconnecting', { attempts: 3, maxAttempts: 10, nextRetryAt: '2026-11-25T12:00:30Z', now }).label, /intento 3 de 10, próximo intento en 30 s/)
    assert.match(describeWaState('reconnecting', { attempts: 6, nextRetryAt: '2026-11-25T12:05:00Z', now }).label, /5 min/)
    assert.match(describeWaState('reconnecting', { attempts: 1, nextRetryAt: '2026-11-25T11:59:00Z', now }).label, /ahora/)
  })
  it('el contacto se muestra como teléfono; una dirección interna (@lid) no se hace pasar por teléfono', () => {
    assert.equal(formatContact('50377770000@s.whatsapp.net'), '+50377770000')
    assert.equal(formatContact('50377770000:12@s.whatsapp.net'), '+50377770000')
    assert.match(formatContact('99887766554433@lid'), /número oculto/)
    assert.equal(formatContact('+50377770000'), '+50377770000')
    assert.equal(formatContact(null), 'Cliente')
  })
})

describe('elección de proveedor por negocio', () => {
  it('cada valor de whatsapp_provider apunta a un adaptador real, y Baileys es el predeterminado y el primero', () => {
    for (const id of Object.values(PROVIDER_ADAPTER)) assert.ok(getAdapter(id), id)
    assert.equal(adapterIdOf(null), 'baileys')
    assert.equal(adapterIdOf('desconocido'), 'baileys')
    assert.equal(adapterIdOf('twilio'), 'twilio')
    assert.equal(adapterIdOf('meta_official'), 'meta')
    assert.equal(listAdapters()[0].id, 'baileys')
  })
})
