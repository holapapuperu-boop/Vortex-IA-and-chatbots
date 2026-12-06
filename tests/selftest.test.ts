import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  buildTestQuestions,
  evaluateGeneral,
  evaluateReply,
  mentionsName,
  mentionsPrice,
  MAX_TEST_QUESTIONS,
  type TestCase,
  type TestItem,
} from '../src/lib/knowledge/selftest'

const it1: TestItem = { name: 'Gafas de sol', price: 20, available: true, synonyms: 'anteojos oscuros, lentes de sol' }
const it2: TestItem = { name: 'Examen de la vista', price: 10, available: true, synonyms: '' }
const it3: TestItem = { name: 'Estuche', price: null, available: true, synonyms: 'funda' }

describe('preguntas de prueba', () => {
  it('se arman desde el catálogo: precio, modismo, general y cosas que no existen', () => {
    const cases = buildTestQuestions([it1, it2, it3])
    const kinds = cases.map((c) => c.kind)
    assert.ok(kinds.includes('price') && kinds.includes('synonym') && kinds.includes('general') && kinds.includes('unknown'))
    assert.ok(cases.some((c) => c.question === '¿Cuánto cuesta Gafas de sol?'))
    assert.ok(cases.some((c) => c.question === '¿Tienen anteojos oscuros?'), 'usa el primer sinónimo')
    assert.equal(cases.some((c) => c.question.includes('Estuche') && c.kind === 'price'), false, 'sin precio no se pregunta el precio')
  })
  it('ignora agotados y nombres genéricos; sin productos solo queda lo de "no existe"', () => {
    const c = buildTestQuestions([{ ...it1, available: false }, { name: 'Servicio 1', price: 5, available: true, synonyms: 'x' }])
    assert.deepEqual(c.map((x) => x.kind), ['unknown', 'unknown'])
    assert.deepEqual(buildTestQuestions([]).map((x) => x.kind), ['unknown', 'unknown'])
  })
  it('respeta el máximo y ids únicos', () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ name: `Producto bueno ${String.fromCharCode(97 + i)}`, price: i + 1, available: true, synonyms: `alias${String.fromCharCode(97 + i)}` }))
    const c = buildTestQuestions(many)
    assert.ok(c.length <= MAX_TEST_QUESTIONS)
    assert.equal(new Set(c.map((x) => x.id)).size, c.length)
  })
})

describe('detección de precios', () => {
  it('acepta las formas habituales', () => {
    for (const r of ['Cuesta $10.', 'son 10 dólares', 'Vale $10.00 con receta', 'el precio es 10']) assert.equal(mentionsPrice(r, 10), true, r)
    assert.equal(mentionsPrice('Son $28.50', 28.5), true)
    assert.equal(mentionsPrice('Son $28,50', 28.5), true)
    assert.equal(mentionsPrice('Cuesta $1,250', 1250), true)
  })
  it('no confunde con otros montos', () => {
    assert.equal(mentionsPrice('Cuesta $100', 10), false)
    assert.equal(mentionsPrice('Cuesta $10.50', 10), false)
    assert.equal(mentionsPrice('Cuesta $210', 10), false)
    assert.equal(mentionsPrice('Cuesta $28.55', 28.5), false)
  })
  it('detecta nombres con tildes y mayúsculas', () => {
    assert.equal(mentionsName('Sí, el EXAMEN de la vísta cuesta $10', 'Examen de la vista'), true)
    assert.equal(mentionsName('No sé', 'Examen de la vista'), false)
  })
})

describe('calificar respuestas', () => {
  const price: TestCase = { id: 'p', kind: 'price', question: '', item: { name: 'Gafas de sol', price: 20 } }
  const syn: TestCase = { id: 's', kind: 'synonym', question: '', item: { name: 'Gafas de sol', price: 20 } }
  const unk: TestCase = { id: 'u', kind: 'unknown', question: '' }

  it('precio: pasa con el precio correcto y falla con otro o sin respuesta', () => {
    assert.equal(evaluateReply(price, 'Las gafas cuestan $20.', false).pass, true)
    assert.equal(evaluateReply(price, 'Las gafas cuestan $25.', false).pass, false)
    assert.equal(evaluateReply(price, '', false).pass, false)
  })
  it('modismo: pasa si reconoce el producto por nombre o por precio', () => {
    assert.equal(evaluateReply(syn, 'Sí, tenemos gafas de sol.', false).pass, true)
    assert.equal(evaluateReply(syn, 'Tenemos unas por $20.', false).pass, true)
    assert.equal(evaluateReply(syn, '¿Qué producto busca exactamente?', false).pass, false)
  })
  it('algo que no existe: debe admitirlo, nunca inventar precio ni decir que sí', () => {
    assert.equal(evaluateReply(unk, 'No tenemos ese producto, pero una persona puede ayudarte.', false).pass, true)
    assert.equal(evaluateReply(unk, 'Eso no aparece en nuestra información.', false).pass, true)
    assert.equal(evaluateReply(unk, 'Te paso con una persona.', true).pass, true)
    assert.equal(evaluateReply(unk, 'Cuesta $5,000,000.', false).pass, false)
    assert.equal(evaluateReply(unk, 'Sí, tenemos de varios tamaños.', false).pass, false)
    assert.equal(evaluateReply(unk, 'Interesante pregunta.', false).pass, false)
  })
  it('general: debe mencionar algo del catálogo', () => {
    assert.equal(evaluateGeneral('Tenemos gafas de sol y exámenes.', ['Gafas de sol']).pass, true)
    assert.equal(evaluateGeneral('Tenemos muchas cosas.', ['Gafas de sol']).pass, false)
    assert.equal(evaluateGeneral('', ['Gafas de sol']).pass, false)
  })
})
