import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it, mock } from 'node:test'
import {
  runLeadCapture,
  runPublicChat,
  type ChatDeps,
  type ChatStore,
  type PublicAssistant,
  type PublicOrg,
  type StoredConversation,
} from '../src/lib/chat/core'
import { MAX_USER_MESSAGES_PER_CONVERSATION } from '../src/lib/chat/schema'
import { hashSessionToken } from '../src/lib/chat/session'
import type { GenerateInput, GenerateOutput } from '../src/lib/ai/engine'
import { AIError } from '../src/lib/ai/types'

// ------------------------------------------------------------------
// Almacén en memoria con dos negocios, para probar el aislamiento
// ------------------------------------------------------------------
interface Msg { id: number; conversationId: string; orgId: string; sender: string; content: string; metadata?: unknown }
interface Conv extends StoredConversation { orgId: string; assistantId: string; reason?: string }
interface Lead { orgId: string; assistantId: string; conversationId: string; name: string; phone: string | null; email: string | null; note: string | null }

function makeWorld() {
  const orgs: PublicOrg[] = [
    { id: 'org-a', name: 'Óptica A', description: null, business_type: 'Óptica', phone: '+503 1111-1111', address: null, status: 'active' },
    { id: 'org-b', name: 'Salón B', description: null, business_type: 'Salón', phone: '+503 2222-2222', address: null, status: 'active' },
    { id: 'org-susp', name: 'Suspendida', description: null, business_type: null, phone: null, address: null, status: 'suspended' },
    { id: 'org-priv', name: 'Privada', description: null, business_type: null, phone: null, address: null, status: 'active' },
  ]
  const slugs: Record<string, string> = { 'optica-a': 'org-a', 'salon-b': 'org-b', suspendida: 'org-susp', privada: 'org-priv' }
  const mk = (id: string): PublicAssistant => ({ id, name: id, provider: 'gemini', model: 'm', system_instructions: null, temperature: 0.4, welcome_message: null, quick_replies: [] })
  const publicAssistants: Record<string, PublicAssistant> = { 'org-a': mk('ast-a'), 'org-b': mk('ast-b'), 'org-susp': mk('ast-s') }
  // org-priv tiene asistente, pero NO es público: no aparece en publicAssistants
  const knowledge: Record<string, { title: string; content: string; category: string | null }[]> = {
    'org-a': [{ title: 'Horario A', content: 'A abre a las 8', category: null }],
    'org-b': [{ title: 'Precio B', content: 'B cobra $50', category: null }],
  }

  const convs = new Map<string, Conv>()
  const msgs: Msg[] = []
  const leads: Lead[] = []
  let seq = 0

  const store: ChatStore = {
    async findOrg(slug) { return orgs.find((o) => o.id === slugs[slug]) ?? null },
    async findPublicAssistant(orgId) { return publicAssistants[orgId] ?? null },
    async findConversation(id, orgId, assistantId) {
      const c = convs.get(id)
      return c && c.orgId === orgId && c.assistantId === assistantId
        ? { id: c.id, status: c.status, session_token_hash: c.session_token_hash }
        : null
    },
    async countUserMessages(cid, orgId) { return msgs.filter((m) => m.conversationId === cid && m.orgId === orgId && m.sender === 'user').length },
    async createConversation({ orgId, assistantId, tokenHash }) {
      const id = `conv-${++seq}`
      convs.set(id, { id, status: 'open', session_token_hash: tokenHash, orgId, assistantId })
      return id
    },
    async insertMessage(p) { msgs.push({ id: ++seq, conversationId: p.conversationId, orgId: p.orgId, sender: p.sender, content: p.content, metadata: p.metadata }); return true },
    async recentMessages(cid, orgId, limit) {
      return msgs.filter((m) => m.conversationId === cid && m.orgId === orgId).slice(-limit).map((m) => ({ sender_type: m.sender, content: m.content }))
    },
    async activeKnowledge(orgId) { return knowledge[orgId] ?? [] },
    async markPending(cid, orgId, reason) { const c = convs.get(cid); if (c && c.orgId === orgId) { c.status = 'pending'; c.reason = reason } },
    async saveLead(p) {
      const i = leads.findIndex((l) => l.conversationId === p.conversationId)
      if (i >= 0) leads[i] = p; else leads.push(p)
      return true
    },
  }
  return { store, convs, msgs, leads }
}

function makeDeps(world: ReturnType<typeof makeWorld>, over: Partial<ChatDeps> = {}) {
  const generated: GenerateInput[] = []
  const usage: unknown[] = []
  const deps: ChatDeps = {
    store: world.store,
    quota: async () => ({ allowed: true }),
    generate: async (input): Promise<GenerateOutput> => {
      generated.push(input)
      return { text: 'Abrimos a las 8.', handoff: false, handoffReason: null, inputTokens: 10, outputTokens: 5, provider: 'gemini', model: 'm' }
    },
    recordUsage: async (u) => { usage.push(u) },
    describeError: (_e, audience) => (audience === 'admin' ? 'DETALLE INTERNO del proveedor' : 'El servicio está saturado.'),
    ...over,
  }
  return { deps, generated, usage }
}

describe('chat público: flujo y seguridad', () => {
  beforeEach(() => { mock.method(console, 'error', () => {}) })
  afterEach(() => { mock.restoreAll() })

  it('404 para slug inexistente, negocio suspendido o asistente no público', async () => {
    const w = makeWorld(); const { deps, generated } = makeDeps(w)
    for (const slug of ['no-existe', 'suspendida', 'privada']) {
      const r = await runPublicChat(deps, { slug, message: 'Hola' })
      assert.equal(r.ok, false, slug)
      assert.equal(r.status, 404, slug)
    }
    assert.equal(generated.length, 0)
    assert.equal(w.convs.size, 0)
  })

  it('crea la conversación, guarda ambos mensajes y registra el consumo', async () => {
    const w = makeWorld(); const { deps, usage } = makeDeps(w)
    const r = await runPublicChat(deps, { slug: 'optica-a', message: '¿Horario?' })
    assert.ok(r.ok)
    assert.equal(r.body.reply, 'Abrimos a las 8.')
    assert.equal(r.body.handoff, false)
    assert.ok(r.body.sessionToken)
    assert.equal('contactPhone' in r.body, false)
    assert.deepEqual(w.msgs.map((m) => [m.sender, m.content]), [['user', '¿Horario?'], ['assistant', 'Abrimos a las 8.']])
    assert.equal(usage.length, 1)
    // en la base solo queda el hash del token, nunca el token
    const stored = w.convs.get(r.body.conversationId)!
    assert.equal(stored.session_token_hash, hashSessionToken(r.body.sessionToken!))
    assert.notEqual(stored.session_token_hash, r.body.sessionToken)
  })

  it('mantiene el contexto: el historial sale de la base de datos, en orden', async () => {
    const w = makeWorld(); const { deps, generated } = makeDeps(w)
    const first = await runPublicChat(deps, { slug: 'optica-a', message: 'Hola' })
    assert.ok(first.ok)
    const second = await runPublicChat(deps, {
      slug: 'optica-a',
      message: '¿Y los sábados?',
      conversationId: first.body.conversationId,
      sessionToken: first.body.sessionToken,
    })
    assert.ok(second.ok)
    assert.equal(second.body.sessionToken, undefined) // el token solo se entrega al crear
    assert.deepEqual(
      generated[1].history.map((m) => [m.role, m.content]),
      [['user', 'Hola'], ['assistant', 'Abrimos a las 8.'], ['user', '¿Y los sábados?']]
    )
  })

  it('usa solo el conocimiento del negocio correspondiente', async () => {
    const w = makeWorld(); const { deps, generated } = makeDeps(w)
    await runPublicChat(deps, { slug: 'optica-a', message: 'Hola' })
    await runPublicChat(deps, { slug: 'salon-b', message: 'Hola' })
    assert.deepEqual(generated[0].knowledge.map((k) => k.title), ['Horario A'])
    assert.deepEqual(generated[1].knowledge.map((k) => k.title), ['Precio B'])
    assert.equal(generated[0].organization.name, 'Óptica A')
    assert.equal(generated[1].organization.name, 'Salón B')
  })

  it('rechaza un token incorrecto sin guardar ni generar nada', async () => {
    const w = makeWorld(); const { deps, generated } = makeDeps(w)
    const first = await runPublicChat(deps, { slug: 'optica-a', message: 'Hola' })
    assert.ok(first.ok)
    const before = w.msgs.length
    const r = await runPublicChat(deps, {
      slug: 'optica-a', message: 'intruso', conversationId: first.body.conversationId, sessionToken: 'A'.repeat(43),
    })
    assert.equal(r.ok, false)
    assert.equal(r.status, 403)
    assert.equal(!r.ok && r.body.code, 'invalid_session')
    assert.equal(w.msgs.length, before)
    assert.equal(generated.length, 1)
  })

  it('aislamiento: una conversación del negocio A no se puede usar desde el negocio B, ni con su token válido', async () => {
    const w = makeWorld(); const { deps, generated } = makeDeps(w)
    const a = await runPublicChat(deps, { slug: 'optica-a', message: 'Hola' })
    assert.ok(a.ok)
    const r = await runPublicChat(deps, {
      slug: 'salon-b', message: 'quiero ver lo de A', conversationId: a.body.conversationId, sessionToken: a.body.sessionToken,
    })
    assert.equal(r.ok, false)
    assert.equal(r.status, 403)
    assert.equal(w.msgs.filter((m) => m.orgId === 'org-b').length, 0)
    assert.equal(generated.length, 1)
  })

  it('una conversación inexistente y una con token malo dan exactamente la misma respuesta', async () => {
    const w = makeWorld(); const { deps } = makeDeps(w)
    const a = await runPublicChat(deps, { slug: 'optica-a', message: 'Hola' })
    assert.ok(a.ok)
    const missing = await runPublicChat(deps, { slug: 'optica-a', message: 'x', conversationId: 'conv-999', sessionToken: 'B'.repeat(43) })
    const wrongToken = await runPublicChat(deps, { slug: 'optica-a', message: 'x', conversationId: a.body.conversationId, sessionToken: 'B'.repeat(43) })
    assert.deepEqual(missing, wrongToken)
  })

  it('no admite mensajes en una conversación cerrada', async () => {
    const w = makeWorld(); const { deps } = makeDeps(w)
    const a = await runPublicChat(deps, { slug: 'optica-a', message: 'Hola' })
    assert.ok(a.ok)
    w.convs.get(a.body.conversationId)!.status = 'closed'
    const r = await runPublicChat(deps, { slug: 'optica-a', message: 'otra', conversationId: a.body.conversationId, sessionToken: a.body.sessionToken })
    assert.equal(r.ok, false)
    assert.equal(r.status, 403)
  })

  it('si la cuota no lo permite: 503 genérico, sin detalles de facturación y sin gastar IA', async () => {
    const w = makeWorld(); const { deps, generated } = makeDeps(w, { quota: async () => ({ allowed: false }) })
    const r = await runPublicChat(deps, { slug: 'optica-a', message: 'Hola' })
    assert.equal(r.ok, false)
    assert.equal(r.status, 503)
    assert.equal(!r.ok && r.body.code, 'unavailable')
    assert.ok(!r.ok && !/plan|suscripci|pago|l[ií]mite/i.test(r.body.error))
    assert.equal(!r.ok && r.body.contactPhone, '+503 1111-1111')
    assert.equal(generated.length, 0)
    assert.equal(w.convs.size, 0)
  })

  it('si el proveedor falla: 502, mensaje apto para el cliente, sin detalle interno ni consumo', async () => {
    const w = makeWorld()
    const { deps, usage } = makeDeps(w, { generate: async () => { throw new AIError('boom', 'provider_error', 500, 'clave sk-SECRETA') } })
    const r = await runPublicChat(deps, { slug: 'optica-a', message: 'Hola' })
    assert.equal(r.ok, false)
    assert.equal(r.status, 502)
    assert.equal(!r.ok && r.body.error, 'El servicio está saturado.')
    assert.ok(!JSON.stringify(r).includes('INTERNO'))
    assert.ok(!JSON.stringify(r).includes('SECRETA'))
    assert.deepEqual(w.msgs.map((m) => m.sender), ['user']) // el mensaje del cliente queda; no hay respuesta falsa
    assert.equal(usage.length, 0)
  })

  it('transferencia humana: marca la conversación como pendiente y ofrece el teléfono', async () => {
    const w = makeWorld()
    const { deps } = makeDeps(w, {
      generate: async () => ({ text: 'Una persona te ayudará.', handoff: true, handoffReason: 'venta' as const, inputTokens: 1, outputTokens: 1, provider: 'gemini', model: 'm' }),
    })
    const r = await runPublicChat(deps, { slug: 'optica-a', message: '¿Aceptan seguro médico?' })
    assert.ok(r.ok)
    assert.equal(r.body.handoff, true)
    assert.equal(r.body.contactPhone, '+503 1111-1111')
    assert.equal(w.convs.get(r.body.conversationId)!.status, 'pending')
    assert.equal(w.convs.get(r.body.conversationId)!.reason, 'venta')
    assert.deepEqual(w.msgs[1].metadata, { provider: 'gemini', model: 'm', handoff: true })
  })

  it('límite de mensajes por conversación', async () => {
    const w = makeWorld(); const { deps, generated } = makeDeps(w)
    const first = await runPublicChat(deps, { slug: 'optica-a', message: 'Hola' })
    assert.ok(first.ok)
    for (let i = 1; i < MAX_USER_MESSAGES_PER_CONVERSATION; i++) {
      w.msgs.push({ id: 1000 + i, conversationId: first.body.conversationId, orgId: 'org-a', sender: 'user', content: `m${i}` })
    }
    const r = await runPublicChat(deps, { slug: 'optica-a', message: 'uno más', conversationId: first.body.conversationId, sessionToken: first.body.sessionToken })
    assert.equal(r.ok, false)
    assert.equal(r.status, 429)
    assert.equal(!r.ok && r.body.code, 'conversation_limit')
    assert.equal(generated.length, 1)
  })

  it('las dos conversaciones del mismo negocio no se mezclan', async () => {
    const w = makeWorld(); const { deps, generated } = makeDeps(w)
    const c1 = await runPublicChat(deps, { slug: 'optica-a', message: 'soy el cliente uno' })
    const c2 = await runPublicChat(deps, { slug: 'optica-a', message: 'soy el cliente dos' })
    assert.ok(c1.ok && c2.ok)
    assert.notEqual(c1.body.conversationId, c2.body.conversationId)
    assert.deepEqual(generated[1].history.map((m) => m.content), ['soy el cliente dos'])
  })
})


describe('solicitud de contacto después de la transferencia', () => {
  beforeEach(() => { mock.method(console, 'error', () => {}) })
  afterEach(() => { mock.restoreAll() })

  async function transferred(slug = 'optica-a') {
    const w = makeWorld()
    const { deps } = makeDeps(w, {
      generate: async () => ({ text: 'Una persona te contactará.', handoff: true, handoffReason: 'cita' as const, inputTokens: 1, outputTokens: 1, provider: 'gemini', model: 'm' }),
    })
    const r = await runPublicChat(deps, { slug, message: 'Quiero una cita el martes' })
    assert.ok(r.ok)
    return { w, conversationId: r.body.conversationId, sessionToken: r.body.sessionToken! }
  }

  it('guarda la solicitud ligada a la conversación y al negocio resueltos por el servidor', async () => {
    const { w, conversationId, sessionToken } = await transferred()
    const r = await runLeadCapture(w.store, { slug: 'optica-a', conversationId, sessionToken, name: 'Ana', phone: '7000-1234' })
    assert.ok(r.ok)
    assert.equal(w.leads.length, 1)
    assert.equal(w.leads[0].orgId, 'org-a')
    assert.equal(w.leads[0].conversationId, conversationId)
    assert.equal(w.leads[0].note, 'Quiero una cita el martes') // sin nota del cliente: lo que pidió
  })

  it('corregir los datos actualiza la misma solicitud (no duplica)', async () => {
    const { w, conversationId, sessionToken } = await transferred()
    await runLeadCapture(w.store, { slug: 'optica-a', conversationId, sessionToken, name: 'Ana', phone: '70001234' })
    await runLeadCapture(w.store, { slug: 'optica-a', conversationId, sessionToken, name: 'Ana P.', email: 'ana@correo.com', note: 'Prefiero tarde' })
    assert.equal(w.leads.length, 1)
    assert.equal(w.leads[0].name, 'Ana P.')
    assert.equal(w.leads[0].note, 'Prefiero tarde')
  })

  it('sin token correcto: misma respuesta 403 y no se guarda nada', async () => {
    const { w, conversationId } = await transferred()
    const bad = await runLeadCapture(w.store, { slug: 'optica-a', conversationId, sessionToken: 'x'.repeat(43), name: 'Ana', phone: '70001234' })
    assert.equal(bad.ok, false)
    assert.equal(bad.status, 403)
    assert.equal(w.leads.length, 0)
  })

  it('no se puede usar la conversación de un negocio con el slug de otro', async () => {
    const { w, conversationId, sessionToken } = await transferred('optica-a')
    const r = await runLeadCapture(w.store, { slug: 'salon-b', conversationId, sessionToken, name: 'Ana', phone: '70001234' })
    assert.equal(r.ok, false)
    assert.equal(r.status, 403)
    assert.equal(w.leads.length, 0)
  })

  it('solo después de una transferencia (conversación pendiente)', async () => {
    const w = makeWorld(); const { deps } = makeDeps(w)
    const chat = await runPublicChat(deps, { slug: 'optica-a', message: 'Hola' })
    assert.ok(chat.ok)
    const r = await runLeadCapture(w.store, { slug: 'optica-a', conversationId: chat.body.conversationId, sessionToken: chat.body.sessionToken!, name: 'Ana', phone: '70001234' })
    assert.equal(r.ok, false)
    assert.equal(r.status, 409)
    assert.equal(w.leads.length, 0)
  })

  it('negocio inexistente o conversación cerrada', async () => {
    const { w, conversationId, sessionToken } = await transferred()
    assert.equal((await runLeadCapture(w.store, { slug: 'no-existe', conversationId, sessionToken, name: 'A', phone: '70001234' })).status, 404)
    w.convs.get(conversationId)!.status = 'closed'
    assert.equal((await runLeadCapture(w.store, { slug: 'optica-a', conversationId, sessionToken, name: 'A', phone: '70001234' })).status, 403)
  })
})
