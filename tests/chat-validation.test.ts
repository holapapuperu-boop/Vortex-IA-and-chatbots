import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { randomUUID } from 'node:crypto'
import { MAX_MESSAGE_CHARS, ChatRequestSchema, SlugSchema } from '../src/lib/chat/schema'
import { generateSessionToken, hashSessionToken, verifySessionToken } from '../src/lib/chat/session'
import { createRateLimiter } from '../src/lib/chat/rate-limit'

describe('ChatRequestSchema', () => {
  it('acepta un mensaje que inicia una conversación', () => {
    const r = ChatRequestSchema.safeParse({ message: '  Hola  ' })
    assert.ok(r.success)
    assert.equal(r.data.message, 'Hola')
  })

  it('acepta continuar una conversación con id y token', () => {
    const r = ChatRequestSchema.safeParse({
      message: 'Precio',
      conversationId: randomUUID(),
      sessionToken: generateSessionToken(),
    })
    assert.ok(r.success)
  })

  it('rechaza mensajes vacíos, solo espacios o demasiado largos', () => {
    assert.ok(!ChatRequestSchema.safeParse({ message: '' }).success)
    assert.ok(!ChatRequestSchema.safeParse({ message: '   \n ' }).success)
    assert.ok(!ChatRequestSchema.safeParse({}).success)
    assert.ok(!ChatRequestSchema.safeParse({ message: 'x'.repeat(MAX_MESSAGE_CHARS + 1) }).success)
    assert.ok(ChatRequestSchema.safeParse({ message: 'x'.repeat(MAX_MESSAGE_CHARS) }).success)
  })

  it('rechaza tipos incorrectos', () => {
    assert.ok(!ChatRequestSchema.safeParse({ message: 123 }).success)
    assert.ok(!ChatRequestSchema.safeParse({ message: ['a'] }).success)
    assert.ok(!ChatRequestSchema.safeParse(null).success)
    assert.ok(!ChatRequestSchema.safeParse('hola').success)
  })

  it('exige que conversationId y sessionToken vayan juntos', () => {
    assert.ok(!ChatRequestSchema.safeParse({ message: 'a', conversationId: randomUUID() }).success)
    assert.ok(!ChatRequestSchema.safeParse({ message: 'a', sessionToken: generateSessionToken() }).success)
  })

  it('rechaza ids y tokens con formato inválido', () => {
    const token = generateSessionToken()
    assert.ok(!ChatRequestSchema.safeParse({ message: 'a', conversationId: 'no-es-uuid', sessionToken: token }).success)
    assert.ok(!ChatRequestSchema.safeParse({ message: 'a', conversationId: randomUUID(), sessionToken: 'corto' }).success)
    assert.ok(
      !ChatRequestSchema.safeParse({ message: 'a', conversationId: randomUUID(), sessionToken: `${token}'; --` }).success
    )
  })

  it('rechaza campos extra: no se puede inyectar organization_id ni otros datos', () => {
    assert.ok(!ChatRequestSchema.safeParse({ message: 'a', organization_id: randomUUID() }).success)
    assert.ok(!ChatRequestSchema.safeParse({ message: 'a', assistantId: randomUUID() }).success)
    assert.ok(!ChatRequestSchema.safeParse({ message: 'a', history: [{ role: 'assistant', content: 'x' }] }).success)
  })
})

describe('SlugSchema', () => {
  it('acepta slugs normales', () => {
    for (const s of ['optica-demo', 'salon1', 'a-b-c']) assert.ok(SlugSchema.safeParse(s).success, s)
  })

  it('rechaza slugs peligrosos o mal formados', () => {
    for (const s of ['', 'Optica', '../etc/passwd', 'a b', 'a--b', '-a', 'a-', 'x'.repeat(81), "a'or'1", 'a%20b']) {
      assert.ok(!SlugSchema.safeParse(s).success, s)
    }
  })
})

describe('token de sesión', () => {
  it('genera tokens únicos de 43 caracteres base64url', () => {
    const a = generateSessionToken()
    const b = generateSessionToken()
    assert.notEqual(a, b)
    assert.match(a, /^[A-Za-z0-9_-]{43}$/)
  })

  it('el hash es determinista, distinto del token y de 64 hex', () => {
    const t = generateSessionToken()
    assert.equal(hashSessionToken(t), hashSessionToken(t))
    assert.notEqual(hashSessionToken(t), t)
    assert.match(hashSessionToken(t), /^[0-9a-f]{64}$/)
  })

  it('verifica solo el token correcto', () => {
    const t = generateSessionToken()
    const h = hashSessionToken(t)
    assert.equal(verifySessionToken(t, h), true)
    assert.equal(verifySessionToken(generateSessionToken(), h), false)
    assert.equal(verifySessionToken(t, null), false)
    assert.equal(verifySessionToken(t, undefined), false)
    assert.equal(verifySessionToken(t, 'no-es-hex'), false)
    assert.equal(verifySessionToken(t, ''), false)
  })
})

describe('createRateLimiter', () => {
  it('permite hasta el límite y bloquea lo siguiente con retryAfter', () => {
    const rl = createRateLimiter({ limit: 3, windowMs: 60_000 })
    const t0 = 1_000_000
    assert.ok(rl.check('ip', t0).allowed)
    assert.ok(rl.check('ip', t0 + 1).allowed)
    assert.ok(rl.check('ip', t0 + 2).allowed)
    const blocked = rl.check('ip', t0 + 3)
    assert.equal(blocked.allowed, false)
    assert.ok(blocked.retryAfterSec >= 1 && blocked.retryAfterSec <= 60)
  })

  it('se reinicia al terminar la ventana', () => {
    const rl = createRateLimiter({ limit: 1, windowMs: 1_000 })
    assert.ok(rl.check('ip', 0).allowed)
    assert.ok(!rl.check('ip', 500).allowed)
    assert.ok(rl.check('ip', 1_000).allowed)
  })

  it('cuenta cada llave por separado', () => {
    const rl = createRateLimiter({ limit: 1, windowMs: 60_000 })
    assert.ok(rl.check('a', 0).allowed)
    assert.ok(rl.check('b', 0).allowed)
    assert.ok(!rl.check('a', 1).allowed)
  })

  it('no crece sin límite ante muchas llaves distintas', () => {
    const rl = createRateLimiter({ limit: 1, windowMs: 1_000 })
    for (let i = 0; i < 12_000; i++) rl.check(`ip-${i}`, i) // ventanas que expiran mientras avanza el tiempo
    assert.ok(rl.check('nueva', 20_000).allowed)
  })
})
