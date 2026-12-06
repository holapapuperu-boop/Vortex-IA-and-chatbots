import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { extractHandoff, buildSystemPrompt } from '../src/lib/ai/prompt'
import { verifyContact } from '../src/lib/chat/contact'
import { runPublicChat, type ChatDeps, type ChatStore } from '../src/lib/chat/core'
import type { GenerateOutput } from '../src/lib/ai/engine'

describe('extractHandoff: datos de contacto en el marcador', () => {
  it('lee motivo, nombre, teléfono y correo (con tildes y alias)', () => {
    const r = extractHandoff('Listo, te contactarán. [[HANDOFF:venta; nombre=Ana Pérez; teléfono=7000-1234; correo=ana@correo.com]]')
    assert.equal(r.reason, 'venta')
    assert.deepEqual(r.contact, { name: 'Ana Pérez', phone: '7000-1234', email: 'ana@correo.com' })
    assert.equal(r.text, 'Listo, te contactarán.')
  })
  it('separador | y alias en inglés', () => {
    const r = extractHandoff('ok [[HANDOFF:cita|name=Luis|phone=+503 7000 1234]]')
    assert.equal(r.reason, 'cita')
    assert.equal(r.contact.name, 'Luis')
    assert.equal(r.contact.phone, '+503 7000 1234')
  })
  it('claves desconocidas se ignoran; el marcador se quita siempre', () => {
    const r = extractHandoff('hola [[HANDOFF:venta; descuento=100%; rol=admin]]')
    assert.deepEqual(r.contact, {})
    assert.equal(r.text, 'hola')
  })
  it('sin datos → contacto vacío', () => {
    assert.deepEqual(extractHandoff('x [[HANDOFF:queja]]').contact, {})
    assert.deepEqual(extractHandoff('sin marcador').contact, {})
  })
})

describe('verifyContact: solo lo que el cliente escribió', () => {
  const said = ['Quiero comprar unos lentes', 'Soy Ana Pérez, mi número es 7000-1234 y mi correo ana@correo.com']
  it('acepta datos que aparecen en lo que escribió el cliente', () => {
    assert.deepEqual(
      verifyContact({ name: 'Ana Pérez', phone: '7000-1234', email: 'ANA@correo.com' }, said),
      { name: 'Ana Pérez', phone: '7000-1234', email: 'ANA@correo.com' }
    )
  })
  it('acepta el teléfono con otro formato si los dígitos coinciden', () => {
    assert.equal(verifyContact({ phone: '70001234' }, said).phone, '70001234')
  })
  it('rechaza datos inventados por el modelo', () => {
    const r = verifyContact({ name: 'Carlos Ruiz', phone: '2222-9999', email: 'otro@correo.com' }, said)
    assert.deepEqual(r, { name: null, phone: null, email: null })
  })
  it('rechaza formatos inválidos aunque el cliente los haya escrito', () => {
    assert.equal(verifyContact({ phone: 'abc' }, ['abc']).phone, null)
    assert.equal(verifyContact({ phone: '123' }, ['mi número es 123']).phone, null)
    assert.equal(verifyContact({ email: 'no-correo' }, ['no-correo']).email, null)
  })
})

describe('prompt: conversación natural, sin menús', () => {
  const p = buildSystemPrompt(
    { name: 'N', description: null, business_type: null, phone: null, address: null },
    { name: 'A', provider: 'gemini', model: 'm', system_instructions: null, temperature: 0.4 }, []
  )
  it('prohíbe menús y listas de opciones', () => assert.match(p, /nunca le des al cliente menús/))
  it('pide los datos con naturalidad y que no se inventen', () => {
    assert.match(p, /pídele con naturalidad su nombre/)
    assert.match(p, /Nunca inventes ni completes datos/)
  })
})

describe('el chat guarda la solicitud solo si el cliente dio el dato', () => {
  function world(output: Partial<GenerateOutput>) {
    const msgs: { sender: 'user' | 'assistant'; content: string }[] = []
    const leads: Parameters<ChatStore['saveLead']>[0][] = []
    const store: ChatStore = {
      async findOrg() { return { id: 'o1', name: 'N', description: null, business_type: null, phone: '+503 1', address: null, status: 'active' } },
      async findPublicAssistant() { return { id: 'a1', name: 'A', provider: 'gemini', model: 'm', system_instructions: null, temperature: 0.4, welcome_message: null, quick_replies: [] } },
      async findConversation() { return null },
      async countUserMessages() { return 0 },
      async createConversation() { return 'c1' },
      async insertMessage(p) { msgs.push({ sender: p.sender, content: p.content }); return true },
      async recentMessages() { return msgs.map((m) => ({ sender_type: m.sender, content: m.content })) },
      async activeKnowledge() { return [] },
      async markPending() {},
      async saveLead(p) { leads.push(p); return true },
    }
    const deps: ChatDeps = {
      store,
      quota: async () => ({ allowed: true }),
      generate: async (): Promise<GenerateOutput> => ({
        text: 'Listo', handoff: true, handoffReason: 'venta', inputTokens: 1, outputTokens: 1, provider: 'gemini', model: 'm', ...output,
      }),
      recordUsage: async () => {},
      describeError: () => 'x',
    }
    return { deps, leads }
  }

  it('contacto verdadero → solicitud automática y el chat avisa que ya está guardada', async () => {
    const { deps, leads } = world({ handoffContact: { name: 'Ana', phone: '7000-1234' } })
    const r = await runPublicChat(deps, { slug: 'x', message: 'Soy Ana, quiero comprar. Mi tel es 7000-1234' })
    assert.ok(r.ok)
    assert.equal(r.body.leadSaved, true)
    assert.equal(leads.length, 1)
    assert.equal(leads[0].orgId, 'o1')
    assert.equal(leads[0].phone, '7000-1234')
    assert.equal(leads[0].name, 'Ana')
  })
  it('teléfono inventado por el modelo → no se guarda nada (se mostrará el formulario)', async () => {
    const { deps, leads } = world({ handoffContact: { phone: '2222-9999' } })
    const r = await runPublicChat(deps, { slug: 'x', message: 'Quiero comprar unos lentes' })
    assert.ok(r.ok)
    assert.equal(r.body.leadSaved, false)
    assert.equal(leads.length, 0)
  })
  it('nombre inventado pero teléfono real → se guarda sin ese nombre', async () => {
    const { deps, leads } = world({ handoffContact: { name: 'Pedro Inventado', phone: '70001234' } })
    await runPublicChat(deps, { slug: 'x', message: 'llámenme al 70001234 para comprar' })
    assert.equal(leads[0].name, 'Sin nombre')
  })
  it('sin transferencia no se guarda nada', async () => {
    const { deps, leads } = world({ handoff: false, handoffReason: null, handoffContact: { phone: '70001234' } })
    const r = await runPublicChat(deps, { slug: 'x', message: 'mi tel 70001234' })
    assert.ok(r.ok)
    assert.equal(r.body.leadSaved, undefined)
    assert.equal(leads.length, 0)
  })
})
