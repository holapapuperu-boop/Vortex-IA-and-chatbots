import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isBroadQuestion } from '../src/lib/knowledge/broad'
import { buildSystemPrompt } from '../src/lib/ai/prompt'

test('detecta preguntas generales', () => {
  for (const q of ['que servicios tienen?', '¿Qué productos venden?', 'me mandas el catálogo', 'cuáles son sus precios', 'qué ofrecen', 'en qué me pueden ayudar']) {
    assert.equal(isBroadQuestion(q), true, q)
  }
})

test('no marca como general una pregunta concreta', () => {
  for (const q of ['cuanto cuesta un corte de barba', 'tienen cita el viernes', 'donde estan ubicados']) {
    assert.equal(isBroadQuestion(q), false, q)
  }
})

test('el prompt explica que es un resumen cuando overview=true', () => {
  const p = buildSystemPrompt(
    { name: 'Salón' } as never,
    { name: 'Sofi', instructions: null, system_prompt: null } as never,
    [],
    { catalogTotal: 3, overview: true, passages: [], catalog: [{ sku: null, name: 'Corte', description: null, category: null, price: 5, currency: 'USD', available: true }] }
  )
  assert.match(p, /RESUMEN del catálogo/)
  assert.match(p, /Corte/)
})
