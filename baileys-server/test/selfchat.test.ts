import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { WAMessage } from '@whiskeysockets/baileys'
import { loadConfig } from '../src/config.js'
import { classify, type SelfChatMode } from '../src/inbound.js'

const ME_PHONE = '50377770000@s.whatsapp.net'
const ME_LID = '99887766554433@lid'
const self = (over: Partial<SelfChatMode> = {}): SelfChatMode => ({
  selfJids: ['50377770000:12@s.whatsapp.net', '99887766554433:12@lid'],
  selfPhone: '+50377770000',
  prefix: '/bot',
  sentIds: new Set(),
  ...over,
})
const own = (text: string, remoteJid = ME_PHONE, extra: Record<string, unknown> = {}, id = 'M1'): WAMessage =>
  ({ key: { id, remoteJid, fromMe: true, ...extra }, message: { conversation: text }, messageTimestamp: 1_700_000_000 }) as unknown as WAMessage

describe('modo de pruebas: "Mensajes a ti mismo"', () => {
  it('sin el modo activo, un mensaje propio se ignora siempre (comportamiento normal)', () => {
    const c = classify(own('/bot hola'))
    assert.deepEqual(c, { kind: 'ignore', reason: 'mensaje propio' })
  })

  it('con el modo activo atiende el chat propio si lleva el prefijo, y quita el prefijo del texto', () => {
    const c = classify(own('/bot ¿Cuánto cuesta?'), self())
    assert.equal(c.kind, 'message')
    if (c.kind === 'message') {
      assert.deepEqual(c.content, { type: 'text', text: '¿Cuánto cuesta?' })
      assert.equal(c.phone, '+50377770000')
    }
  })

  it('el prefijo no distingue mayúsculas', () => {
    assert.equal(classify(own('/BOT hola'), self()).kind, 'message')
  })

  it('sin prefijo se ignora: así el bot no se contesta a sí mismo', () => {
    assert.deepEqual(classify(own('Hola, soy el bot'), self()), { kind: 'ignore', reason: 'mensaje propio sin prefijo' })
  })

  it('solo el prefijo, sin texto, se ignora', () => {
    assert.equal(classify(own('/bot   '), self()).kind, 'ignore')
  })

  it('ignora lo que el propio bot envió (por id), aunque lleve el prefijo', () => {
    const c = classify(own('/bot respuesta del bot', ME_PHONE, {}, 'SENT-1'), self({ sentIds: new Set(['SENT-1']) }))
    assert.deepEqual(c, { kind: 'ignore', reason: 'respuesta del propio bot' })
  })

  it('reconoce el chat propio con dirección oculta @lid, y por remoteJidAlt', () => {
    const viaLid = classify(own('/bot hola', ME_LID), self())
    assert.equal(viaLid.kind, 'message')
    if (viaLid.kind === 'message') assert.equal(viaLid.phone, '+50377770000') // el teléfono propio, no derivado del LID
    const viaAlt = classify(own('/bot hola', '12345678901234@lid', { remoteJidAlt: ME_PHONE }), self())
    assert.equal(viaAlt.kind, 'message')
  })

  it('un mensaje propio a OTRA persona nunca se atiende, ni con prefijo', () => {
    const c = classify(own('/bot hola', '50370001111@s.whatsapp.net'), self())
    assert.deepEqual(c, { kind: 'ignore', reason: 'mensaje propio a otro chat' })
  })

  it('un grupo con el propio número tampoco', () => {
    assert.equal(classify(own('/bot hola', '1203630@g.us'), self()).kind, 'ignore')
  })

  it('no cambia el trato de los mensajes de clientes', () => {
    const m = { key: { id: 'C1', remoteJid: '50370001111@s.whatsapp.net', fromMe: false }, message: { conversation: 'Hola' }, messageTimestamp: 1_700_000_000 } as unknown as WAMessage
    const c = classify(m, self())
    assert.equal(c.kind, 'message')
    if (c.kind === 'message') assert.deepEqual(c.content, { type: 'text', text: 'Hola' })
  })
})

describe('configuración del modo de pruebas', () => {
  const ok = { VORTEX_INTERNAL_SECRET: 'x'.repeat(32), NEXT_APP_URL: 'http://localhost:3000', SUPABASE_URL: 'https://abc.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'k', SESSION_ENCRYPTION_KEY: 'ab'.repeat(32) }
  it('viene apagado por defecto y con prefijo /bot', () => {
    const c = loadConfig(ok)
    assert.equal(c.devSelfChat, false)
    assert.equal(c.devSelfChatPrefix, '/bot')
  })
  it('se activa solo con DEV_ALLOW_SELF_CHAT=1', () => {
    assert.equal(loadConfig({ ...ok, DEV_ALLOW_SELF_CHAT: '1' }).devSelfChat, true)
    assert.equal(loadConfig({ ...ok, DEV_ALLOW_SELF_CHAT: 'true' }).devSelfChat, false)
  })
  it('el servidor se niega a arrancar con el modo activo y NODE_ENV=production', () => {
    assert.throws(() => loadConfig({ ...ok, DEV_ALLOW_SELF_CHAT: '1', NODE_ENV: 'production' }), /DEV_ALLOW_SELF_CHAT/)
  })
  it('valida el prefijo', () => {
    assert.throws(() => loadConfig({ ...ok, DEV_ALLOW_SELF_CHAT: '1', DEV_SELF_CHAT_PREFIX: 'con espacio' }), /DEV_SELF_CHAT_PREFIX/)
    assert.equal(loadConfig({ ...ok, DEV_ALLOW_SELF_CHAT: '1', DEV_SELF_CHAT_PREFIX: '!bot' }).devSelfChatPrefix, '!bot')
  })
})
