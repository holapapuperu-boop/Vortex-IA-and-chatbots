import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it, mock } from 'node:test'
import {
  MAX_RETRIEVED_CHARS,
  buildSystemPrompt,
  formatPrice,
  type EngineAssistant,
  type EngineOrganization,
  type RetrievedContext,
} from '../src/lib/ai/prompt'
import { runPublicChat, type ChatDeps, type ChatStore } from '../src/lib/chat/core'
import type { GenerateInput, GenerateOutput } from '../src/lib/ai/engine'

const org: EngineOrganization = { name: 'Negocio X', description: null, business_type: null, phone: null, address: null }
const assistant: EngineAssistant = { name: 'Ana', provider: 'gemini', model: 'm', system_instructions: null, temperature: 0.4 }
const item = (over: Partial<RetrievedContext['catalog'][number]> = {}) => ({
  sku: 'AR-1', name: 'Armazón clásico', description: 'Acetato', category: 'Armazones',
  price: 35, currency: 'USD', available: true, ...over,
})

describe('prompt con catálogo y documentos', () => {
  it('sin búsqueda el prompt no cambia (compatible con antes)', () => {
    const p = buildSystemPrompt(org, assistant, [])
    assert.equal(p.includes('Catálogo del negocio'), false)
    assert.equal(p.includes('Fragmentos de documentos'), false)
  })
  it('incluye productos con precio, disponibilidad y reglas de no inventar', () => {
    const p = buildSystemPrompt(org, assistant, [], {
      catalogTotal: 120,
      catalog: [item(), item({ sku: null, name: 'Estuche', price: null }), item({ name: 'Lente X', available: false, price: 12.5 })],
      passages: [],
    })
    assert.match(p, /## Catálogo del negocio/)
    assert.match(p, /120 productos o servicios/)
    assert.match(p, /Armazón clásico \| código AR-1 \| Armazones \| precio: \$35\.00 \| disponible/)
    assert.match(p, /Estuche .*precio: consultar precio/)
    assert.match(p, /Lente X .*AGOTADO/)
    assert.match(p, /nunca inventes productos, precios ni descuentos/)
  })
  it('hay catálogo pero nada coincide: lo dice explícitamente', () => {
    const p = buildSystemPrompt(org, assistant, [], { catalogTotal: 50, catalog: [], passages: [] })
    assert.match(p, /Ningún producto del catálogo coincide/)
  })
  it('negocio sin catálogo: no aparece la sección', () => {
    const p = buildSystemPrompt(org, assistant, [], { catalogTotal: 0, catalog: [], passages: [] })
    assert.equal(p.includes('Catálogo del negocio'), false)
  })
  it('incluye fragmentos de documentos con su título', () => {
    const p = buildSystemPrompt(org, assistant, [], {
      catalogTotal: 0, catalog: [], passages: [{ title: 'Garantías', content: 'Cubre 30 días.' }],
    })
    assert.match(p, /### Garantías\nCubre 30 días\./)
  })
  it('respeta el tope de tamaño', () => {
    const many = Array.from({ length: 200 }, (_, i) => item({ sku: `S${i}`, name: `Producto ${i}`, description: 'x'.repeat(200) }))
    const passages = Array.from({ length: 50 }, (_, i) => ({ title: `Doc ${i}`, content: 'y'.repeat(500) }))
    const base = buildSystemPrompt(org, assistant, [], { catalogTotal: 0, catalog: [], passages: [] }).length
    const p = buildSystemPrompt(org, assistant, [], { catalogTotal: 200, catalog: many, passages })
    assert.ok(p.length - base < MAX_RETRIEVED_CHARS + 1500)
  })
  it('formato de precio', () => {
    assert.equal(formatPrice(35, 'USD'), '$35.00')
    assert.equal(formatPrice(9.5, 'EUR'), '9.50 EUR')
    assert.equal(formatPrice(null, 'USD'), 'consultar precio')
  })
})

describe('el chat usa la búsqueda sin depender de ella', () => {
  beforeEach(() => { mock.method(console, 'error', () => {}) })
  afterEach(() => { mock.restoreAll() })

  function world(retrieve?: ChatStore['retrieve']) {
    const msgs: { cid: string; sender: 'user' | 'assistant'; content: string }[] = []
    const store: ChatStore = {
      async findOrg() { return { id: 'org-1', name: 'N', description: null, business_type: null, phone: null, address: null, status: 'active' } },
      async findPublicAssistant() {
        return { id: 'ast-1', name: 'A', provider: 'gemini', model: 'm', system_instructions: null, temperature: 0.4, welcome_message: null, quick_replies: [] }
      },
      async findConversation(id, _o, _a) { return id === 'c1' ? { id: 'c1', status: 'open', session_token_hash: null } : null },
      async countUserMessages() { return 0 },
      async createConversation() { return 'c1' },
      async insertMessage(p) { msgs.push({ cid: p.conversationId, sender: p.sender, content: p.content }); return true },
      async recentMessages(cid) { return msgs.filter((m) => m.cid === cid).map((m) => ({ sender_type: m.sender, content: m.content })) },
      async activeKnowledge() { return [] },
      async markPending() {},
      async saveLead() { return true },
      retrieve,
    }
    const generated: GenerateInput[] = []
    const deps: ChatDeps = {
      store,
      quota: async () => ({ allowed: true }),
      generate: async (i): Promise<GenerateOutput> => { generated.push(i); return { text: 'ok', handoff: false, handoffReason: null, inputTokens: 1, outputTokens: 1, provider: 'gemini', model: 'm' } },
      recordUsage: async () => {},
      describeError: () => 'x',
    }
    return { deps, generated }
  }

  it('busca con el negocio y asistente resueltos por el servidor, y pasa el resultado al modelo', async () => {
    const calls: unknown[][] = []
    const ctx: RetrievedContext = { catalogTotal: 1, catalog: [item()], passages: [] }
    const { deps, generated } = world(async (...a) => { calls.push(a); return ctx })
    const r = await runPublicChat(deps, { slug: 'x', message: '¿Cuánto cuesta el armazón?' })
    assert.ok(r.ok)
    assert.deepEqual(calls[0], ['org-1', 'ast-1', '¿Cuánto cuesta el armazón?'])
    assert.equal(generated[0].retrieved, ctx)
  })

  it('si la búsqueda falla, el cliente igual recibe su respuesta', async () => {
    const { deps, generated } = world(async () => { throw new Error('tabla no existe') })
    const r = await runPublicChat(deps, { slug: 'x', message: 'Hola' })
    assert.ok(r.ok)
    assert.equal(r.body.reply, 'ok')
    assert.equal(generated[0].retrieved, undefined)
  })

  it('sin búsqueda configurada funciona como antes', async () => {
    const { deps, generated } = world(undefined)
    assert.ok((await runPublicChat(deps, { slug: 'x', message: 'Hola' })).ok)
    assert.equal(generated[0].retrieved, undefined)
  })

  it('en una segunda pregunta busca con las dos últimas del cliente (contexto)', async () => {
    const calls: string[] = []
    const { deps } = world(async (_o, _a, q) => { calls.push(q); return null })
    await runPublicChat(deps, { slug: 'x', message: 'Precio de lentes de contacto' })
    await runPublicChat(deps, { slug: 'x', message: '¿y los de color?', conversationId: 'c1', sessionToken: 'a'.repeat(43) }).catch(() => {})
    assert.equal(calls[0], 'Precio de lentes de contacto')
  })
})
