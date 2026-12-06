import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  HANDOFF_MARKER,
  MAX_KNOWLEDGE_CHARS,
  buildSystemPrompt,
  extractHandoff,
  normalizeHistory,
  type EngineAssistant,
  type EngineOrganization,
} from '../src/lib/ai/prompt'
import { AIError } from '../src/lib/ai/types'

const org: EngineOrganization = {
  name: 'Óptica Visión Clara',
  description: 'Óptica ficticia',
  business_type: 'Óptica',
  phone: '+503 2222-0000',
  address: 'Plaza Demo, local 12',
}
const assistant: EngineAssistant = {
  name: 'Vera',
  provider: 'gemini',
  model: 'gemini-3.5-flash-lite',
  system_instructions: 'Sé amable.',
  temperature: 0.4,
}

describe('buildSystemPrompt', () => {
  const prompt = buildSystemPrompt(org, assistant, [
    { title: 'Horarios', content: 'Lunes a viernes 8:00 a 18:00', category: 'Horarios' },
  ])

  it('identifica al asistente y al negocio', () => {
    assert.match(prompt, /Eres Vera, el asistente virtual de Óptica Visión Clara/)
    assert.match(prompt, /\+503 2222-0000/)
  })

  it('incluye la base de conocimiento', () => {
    assert.match(prompt, /### Horarios \(Horarios\)\nLunes a viernes 8:00 a 18:00/)
  })

  it('prohíbe inventar datos y manda a una persona cuando falta información', () => {
    assert.match(prompt, /Nunca inventes ni estimes precios, horarios/)
    assert.match(prompt, /ÚNICAMENTE la base de conocimiento/)
    assert.ok(prompt.includes(HANDOFF_MARKER))
  })

  it('incluye las instrucciones específicas del negocio', () => {
    assert.match(prompt, /Instrucciones específicas del negocio:\nSé amable\./)
  })

  it('avisa cuando el negocio no cargó conocimiento', () => {
    assert.match(buildSystemPrompt(org, assistant, []), /todavía no ha cargado información/)
  })

  it('respeta el tope de conocimiento y no corta una entrada a la mitad', () => {
    const big = 'x'.repeat(MAX_KNOWLEDGE_CHARS - 100)
    const p = buildSystemPrompt(org, assistant, [
      { title: 'Grande', content: big, category: null },
      { title: 'NoCabe', content: 'y'.repeat(500), category: null },
    ])
    assert.ok(p.includes('### Grande'))
    assert.ok(!p.includes('### NoCabe'))
  })

  it('solo contiene el conocimiento que se le entrega (no mezcla negocios)', () => {
    const p = buildSystemPrompt(org, assistant, [{ title: 'Precio A', content: 'A cuesta $1', category: null }])
    assert.ok(!p.includes('Salón'))
    assert.ok(!p.includes('B cuesta'))
  })
})

describe('normalizeHistory', () => {
  it('une mensajes consecutivos del mismo rol', () => {
    const out = normalizeHistory([
      { role: 'user', content: 'Hola' },
      { role: 'user', content: '¿Horario?' },
    ])
    assert.deepEqual(out, [{ role: 'user', content: 'Hola\n¿Horario?' }])
  })

  it('descarta mensajes vacíos y los asistentes al inicio', () => {
    const out = normalizeHistory([
      { role: 'assistant', content: 'Bienvenido' },
      { role: 'user', content: '   ' },
      { role: 'user', content: 'Precio' },
    ])
    assert.deepEqual(out, [{ role: 'user', content: 'Precio' }])
  })

  it('conserva el orden y la alternancia', () => {
    const out = normalizeHistory([
      { role: 'user', content: 'a' },
      { role: 'assistant', content: 'b' },
      { role: 'user', content: 'c' },
    ])
    assert.deepEqual(out.map((m) => m.role), ['user', 'assistant', 'user'])
  })

  it('falla si el historial no termina con un mensaje del usuario', () => {
    assert.throws(
      () => normalizeHistory([{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }]),
      (err) => err instanceof AIError && err.code === 'invalid_request'
    )
    assert.throws(() => normalizeHistory([]), AIError)
  })
})

describe('extractHandoff', () => {
  it('sin marcador devuelve el texto tal cual', () => {
    assert.deepEqual(extractHandoff('  Abrimos a las 8.  '), { text: 'Abrimos a las 8.', handoff: false, reason: null, contact: {} })
  })

  it('quita el marcador y avisa la transferencia', () => {
    const r = extractHandoff(`No tengo ese dato. Una persona te ayudará. ${HANDOFF_MARKER}`)
    assert.equal(r.handoff, true)
    assert.equal(r.text, 'No tengo ese dato. Una persona te ayudará.')
    assert.ok(!r.text.includes('HANDOFF'))
  })

  it('tolera mayúsculas, espacios y marcadores repetidos', () => {
    const r = extractHandoff('Claro [[ handoff ]] listo [[HANDOFF]]')
    assert.equal(r.handoff, true)
    assert.ok(!/handoff/i.test(r.text))
  })

  it('si el modelo solo escribe el marcador, usa un mensaje de respaldo', () => {
    const r = extractHandoff(HANDOFF_MARKER)
    assert.equal(r.handoff, true)
    assert.match(r.text, /persona del equipo/)
  })

  it('puede llamarse varias veces seguidas con el mismo resultado (sin estado oculto)', () => {
    const raw = `Hola ${HANDOFF_MARKER}`
    assert.equal(extractHandoff(raw).handoff, true)
    assert.equal(extractHandoff(raw).handoff, true)
  })
})


describe('motivo de la transferencia', () => {
  it('reconoce el motivo y lo quita del texto', () => {
    const r = extractHandoff('Con gusto, una persona te contactará. [[HANDOFF:venta]]')
    assert.deepEqual(r, { text: 'Con gusto, una persona te contactará.', handoff: true, reason: 'venta', contact: {} })
    assert.equal(extractHandoff('Listo [[ handoff : CITA ]]').reason, 'cita')
    assert.equal(extractHandoff('x [[HANDOFF=queja]]').reason, 'queja')
    assert.equal(extractHandoff('x [[HANDOFF:consulta]]').reason, 'consulta')
  })
  it('sin motivo o con motivo desconocido → "otra" (el modelo no inventa categorías)', () => {
    assert.equal(extractHandoff('x [[HANDOFF]]').reason, 'otra')
    assert.equal(extractHandoff('x [[HANDOFF:admin]]').reason, 'otra')
    assert.equal(extractHandoff('x [[HANDOFF:gratis-todo]]').reason, 'otra')
  })
  it('el motivo nunca queda visible para el cliente', () => {
    const r = extractHandoff('Hola [[HANDOFF:venta]] y [[HANDOFF:cita]]')
    assert.ok(!/handoff|venta|cita/i.test(r.text))
  })
  it('el prompt explica los motivos', () => {
    const p = buildSystemPrompt(org, assistant, [])
    assert.match(p, /\[\[HANDOFF:motivo\]\]/)
    assert.match(p, /venta/)
    assert.match(p, /cita/)
  })
})
