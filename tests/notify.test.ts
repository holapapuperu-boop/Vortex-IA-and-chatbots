import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { cleanRecipients, isValidEmail, MAX_RECIPIENTS } from '../src/lib/notify/recipients'
import { buildNotice, escapeHtml, oneLine } from '../src/lib/notify/templates'
import type { NotifyEvent } from '../src/lib/notify/event'
import { runLeadCapture, runPublicChat, type ChatDeps, type ChatStore } from '../src/lib/chat/core'
import { generateSessionToken, hashSessionToken } from '../src/lib/chat/session'
import type { GenerateOutput } from '../src/lib/ai/engine'

describe('destinatarios', () => {
  it('valida, pasa a minúsculas y quita repetidos (el correo de avisos va primero)', () => {
    assert.deepEqual(cleanRecipients(['Ventas@Negocio.com', 'dueno@x.com', 'ventas@negocio.com', null, undefined, '  ']), ['ventas@negocio.com', 'dueno@x.com'])
  })
  it('descarta correos inválidos o con trucos', () => {
    for (const bad of ['sin-arroba', 'a@b', 'a b@c.com', 'a@b.com, c@d.com', '<x@y.com>', 'a@b.com;c@d.com', 'x'.repeat(200) + '@a.com']) {
      assert.equal(isValidEmail(bad), false, bad)
    }
    assert.deepEqual(cleanRecipients(['a@b.com, c@d.com']), [])
  })
  it('máximo de destinatarios', () => {
    const many = Array.from({ length: 20 }, (_, i) => `u${i}@x.com`)
    assert.equal(cleanRecipients(many).length, MAX_RECIPIENTS)
  })
})

const base = { orgName: 'Óptica Visión', appUrl: 'https://app.vortex.sv/', customerTexts: [] as string[] }

describe('texto de los avisos', () => {
  it('transferencia sin contacto: motivo, lo que pidió y que se avisará si deja datos', () => {
    const n = buildNotice({ ...base, kind: 'handoff', reason: 'venta', customerTexts: ['Quiero unos lentes', 'Cuánto cuestan?'], contact: null })
    assert.equal(n.subject, 'Quiere comprar · Óptica Visión')
    assert.match(n.text, /Quiero unos lentes/)
    assert.match(n.text, /Todavía no dejó teléfono ni correo/)
    assert.match(n.text, /https:\/\/app\.vortex\.sv\/portal\/leads/)
    assert.equal(n.text.includes('//portal'), false, 'sin doble barra')
  })
  it('con contacto: lo incluye y ya no dice que falta', () => {
    const n = buildNotice({ ...base, kind: 'handoff', reason: 'cita', contact: { name: 'Ana', phone: '7000-1234', email: 'ana@x.com' } })
    assert.match(n.text, /Nombre: Ana/)
    assert.match(n.text, /Teléfono: 7000-1234/)
    assert.match(n.text, /Correo: ana@x\.com/)
    assert.equal(n.text.includes('Todavía no dejó'), false)
  })
  it('datos de contacto dejados después: asunto con el nombre', () => {
    const n = buildNotice({ ...base, kind: 'lead_contact', reason: null, contact: { name: 'Luis', phone: '7000-1234', email: null } })
    assert.equal(n.subject, 'Dejó sus datos: Luis · Óptica Visión')
  })
  it('aviso de prueba: sin motivo ni datos de cliente', () => {
    const n = buildNotice({ ...base, kind: 'test', reason: null, contact: null })
    assert.match(n.subject, /^Aviso de prueba/)
    assert.equal(n.text.includes('Motivo'), false)
  })
  it('lo que escribió el cliente NO puede inyectar HTML ni romper el asunto', () => {
    const evil = '<script>alert(1)</script><img src=x onerror=alert(2)>"\'&'
    const n = buildNotice({ ...base, kind: 'handoff', reason: 'queja', customerTexts: [evil], contact: { name: '</b><a href="http://malo.com">x</a>', phone: '7000-1234', email: null } })
    assert.equal(n.html.includes('<script>'), false)
    assert.equal(n.html.includes('<img'), false)
    assert.equal(n.html.includes('<a href="http://malo.com">'), false)
    assert.match(n.html, /&lt;script&gt;/)
    const withBreaks = buildNotice({ ...base, orgName: 'Neg\r\nBcc: x@y.com', kind: 'handoff', reason: 'otra', contact: null })
    assert.equal(/[\r\n]/.test(withBreaks.subject), false)
  })
  it('recorta textos largos y solo lleva los últimos 3 mensajes', () => {
    const n = buildNotice({ ...base, kind: 'handoff', reason: 'otra', customerTexts: ['uno', 'dos', 'tres', 'cuatro', 'x'.repeat(2000)], contact: null })
    assert.equal(n.text.includes('“uno”'), false)
    assert.equal(n.text.includes('“dos”'), false)
    assert.ok(n.text.length < 1500)
  })
  it('motivo desconocido cae en el genérico; helpers', () => {
    assert.match(buildNotice({ ...base, kind: 'handoff', reason: 'hackeo', contact: null }).subject, /^Necesita hablar con una persona/)
    assert.equal(escapeHtml(`<&>"'`), '&lt;&amp;&gt;&quot;&#39;')
    assert.equal(oneLine('a\n\n b\t c d', 50), 'a b c d')
  })
})

describe('el chat avisa al negocio sin depender del aviso', () => {
  function world(output: Partial<GenerateOutput>, notify?: ChatDeps['notify']) {
    const msgs: { sender: 'user' | 'assistant'; content: string }[] = []
    const token = generateSessionToken()
    const store: ChatStore = {
      async findOrg() { return { id: 'o1', name: 'N', description: null, business_type: null, phone: null, address: null, status: 'active' } },
      async findPublicAssistant() { return { id: 'a1', name: 'A', provider: 'gemini', model: 'm', system_instructions: null, temperature: 0.4, welcome_message: null, quick_replies: [] } },
      async findConversation() { return { id: 'c1', status: 'pending', session_token_hash: hashSessionToken(token) } },
      async countUserMessages() { return 0 },
      async createConversation() { return 'c1' },
      async insertMessage(p) { msgs.push({ sender: p.sender, content: p.content }); return true },
      async recentMessages() { return msgs.map((m) => ({ sender_type: m.sender, content: m.content })) },
      async activeKnowledge() { return [] },
      async markPending() {},
      async saveLead() { return true },
    }
    const deps: ChatDeps = {
      store,
      quota: async () => ({ allowed: true }),
      generate: async (): Promise<GenerateOutput> => ({ text: 'Listo', handoff: true, handoffReason: 'venta', inputTokens: 1, outputTokens: 1, provider: 'gemini', model: 'm', ...output }),
      recordUsage: async () => {},
      describeError: () => 'x',
      notify,
    }
    return { deps, store, token }
  }

  it('transferencia sin datos de contacto → aviso inmediato con motivo y sin contacto', async () => {
    const events: NotifyEvent[] = []
    const { deps } = world({}, (e) => events.push(e))
    const r = await runPublicChat(deps, { slug: 'x', message: 'Quiero comprar lentes' })
    assert.ok(r.ok)
    assert.deepEqual(events, [{ kind: 'handoff', orgId: 'o1', conversationId: 'c1', reason: 'venta', contact: null }])
  })
  it('transferencia con teléfono real → el aviso ya lleva el contacto', async () => {
    const events: NotifyEvent[] = []
    const { deps } = world({ handoffContact: { name: 'Ana', phone: '7000-1234' } }, (e) => events.push(e))
    await runPublicChat(deps, { slug: 'x', message: 'Soy Ana, quiero comprar. Mi tel es 7000-1234' })
    assert.equal(events.length, 1)
    assert.deepEqual(events[0].contact, { name: 'Ana', phone: '7000-1234', email: null })
  })
  it('teléfono inventado por el modelo → el aviso no lo incluye', async () => {
    const events: NotifyEvent[] = []
    const { deps } = world({ handoffContact: { phone: '2222-9999' } }, (e) => events.push(e))
    await runPublicChat(deps, { slug: 'x', message: 'Quiero comprar' })
    assert.equal(events[0].contact, null)
  })
  it('sin transferencia no hay aviso', async () => {
    const events: NotifyEvent[] = []
    const { deps } = world({ handoff: false, handoffReason: null }, (e) => events.push(e))
    await runPublicChat(deps, { slug: 'x', message: 'Hola' })
    assert.equal(events.length, 0)
  })
  it('si el aviso falla (lanza), el cliente igual recibe su respuesta', async () => {
    const { deps } = world({}, () => { throw new Error('boom') })
    const r = await runPublicChat(deps, { slug: 'x', message: 'Quiero comprar' })
    assert.ok(r.ok)
    assert.equal(r.body.reply, 'Listo')
    assert.equal(r.body.handoff, true)
  })
  it('funciona igual sin ningún aviso configurado', async () => {
    const { deps } = world({})
    assert.ok((await runPublicChat(deps, { slug: 'x', message: 'Quiero comprar' })).ok)
  })
  it('datos dejados en el formulario → aviso de tipo "lead" con los datos', async () => {
    const events: NotifyEvent[] = []
    const { store, token } = world({})
    const r = await runLeadCapture(store, { slug: 'x', conversationId: 'c1', sessionToken: token, name: 'Luis', phone: '7000-1234' }, (e) => events.push(e))
    assert.ok(r.ok)
    assert.deepEqual(events, [{ kind: 'lead', orgId: 'o1', conversationId: 'c1', reason: null, contact: { name: 'Luis', phone: '7000-1234', email: null } }])
  })
  it('formulario con sesión inválida → no se guarda ni se avisa', async () => {
    const events: NotifyEvent[] = []
    const { store } = world({})
    const r = await runLeadCapture(store, { slug: 'x', conversationId: 'c1', sessionToken: 'falso', name: 'Luis', phone: '7000-1234' }, (e) => events.push(e))
    assert.equal(r.ok, false)
    assert.equal(events.length, 0)
  })
  it('un aviso que lanza no rompe el formulario', async () => {
    const { store, token } = world({})
    const r = await runLeadCapture(store, { slug: 'x', conversationId: 'c1', sessionToken: token, name: 'Luis', phone: '7000-1234' }, () => { throw new Error('boom') })
    assert.ok(r.ok)
  })
})
