import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { buildSearchQuery, runPublicChat, type ChatDeps, type ChatStore } from '../src/lib/chat/core'
import type { GenerateOutput } from '../src/lib/ai/engine'
import type { HandoffReason } from '../src/lib/ai/prompt'
import { buildSystemPrompt } from '../src/lib/ai/prompt'

describe('texto de búsqueda con contexto', () => {
  it('suma las dos últimas del cliente y el inicio de la última respuesta del asistente', () => {
    const q = buildSearchQuery([
      { sender_type: 'user', content: 'quiero cortarme la barba' },
      { sender_type: 'assistant', content: 'Tenemos corte de barba a $5.' },
      { sender_type: 'user', content: 'y cuanto cuesta?' },
    ])
    assert.match(q, /barba/)
    assert.match(q, /cuanto cuesta/)
    assert.match(q, /\$5/)
  })
  it('recorta la respuesta del asistente a 200 caracteres', () => {
    const q = buildSearchQuery([{ sender_type: 'assistant', content: 'x'.repeat(900) }])
    assert.equal(q.length, 200)
  })
})

function world(reason: HandoffReason | null) {
  const logged: unknown[] = []
  const msgs: { sender: 'user' | 'assistant'; content: string }[] = []
  const store: ChatStore = {
    async findOrg() { return { id: 'o1', name: 'N', description: null, business_type: null, phone: null, address: null, status: 'active' } },
    async findPublicAssistant() { return { id: 'a1', name: 'A', provider: 'gemini', model: 'm', system_instructions: null, temperature: 0.4, welcome_message: null, quick_replies: [] } },
    async findConversation() { return null },
    async countUserMessages() { return 0 },
    async createConversation() { return 'c1' },
    async insertMessage(p) { msgs.push({ sender: p.sender, content: p.content }); return true },
    async recentMessages() { return msgs.map((m) => ({ sender_type: m.sender, content: m.content })) },
    async activeKnowledge() { return [] },
    async markPending() {},
    async saveLead() { return true },
    async logUnanswered(p) { logged.push(p) },
  }
  const deps: ChatDeps = {
    store,
    quota: async () => ({ allowed: true }),
    generate: async (): Promise<GenerateOutput> => ({ text: 'x', handoff: reason !== null, handoffReason: reason, inputTokens: 1, outputTokens: 1, provider: 'gemini', model: 'm' }),
    recordUsage: async () => {},
    describeError: () => 'x',
  }
  return { deps, logged }
}

describe('registro de preguntas sin respuesta', () => {
  it('se anota cuando transfiere por "consulta" u "otra"', async () => {
    for (const reason of ['consulta', 'otra'] as const) {
      const { deps, logged } = world(reason)
      await runPublicChat(deps, { slug: 's', message: '¿tienen cremas?' })
      assert.equal(logged.length, 1)
      assert.deepEqual(logged[0], { orgId: 'o1', assistantId: 'a1', conversationId: 'c1', question: '¿tienen cremas?', reason })
    }
  })
  it('NO se anota si transfiere por venta, cita o queja, ni si no transfiere', async () => {
    for (const reason of ['venta', 'cita', 'queja', null] as const) {
      const { deps, logged } = world(reason)
      await runPublicChat(deps, { slug: 's', message: 'hola' })
      assert.equal(logged.length, 0, String(reason))
    }
  })
  it('si registrar falla, el cliente igual recibe su respuesta', async () => {
    const { deps } = world('consulta')
    deps.store.logUnanswered = async () => { throw new Error('tabla no existe') }
    const r = await runPublicChat(deps, { slug: 's', message: 'hola' })
    assert.ok(r.ok)
  })
})

describe('catálogo completo', () => {
  it('el prompt lo indica y pide confirmar sinónimos antes de decir que no existe', () => {
    const p = buildSystemPrompt(
      { name: 'Salón' } as never,
      { name: 'Sofi', instructions: null, system_prompt: null } as never,
      [],
      { catalogTotal: 1, overview: true, passages: [], catalog: [{ sku: null, name: 'Tinte completo', description: null, category: null, price: 20, currency: 'USD', available: true }] }
    )
    assert.match(p, /catálogo COMPLETO/)
    assert.match(p, /sinónimos/)
    assert.match(p, /Tinte completo/)
  })
})
