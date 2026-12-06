import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { canEnrich, findDuplicateNames, isGenericName, levelFor, scoreItem, summarizeCatalog } from '../src/lib/knowledge/quality'

const full = { name: 'Examen de la vista', description: 'Revisión completa con optometrista certificado', category: 'Servicios', price: 10 }

describe('calidad del catálogo', () => {
  it('un producto completo saca 100 y sin problemas', () => {
    const q = scoreItem(full)
    assert.equal(q.score, 100)
    assert.deepEqual(q.issues, [])
  })
  it('detecta nombres genéricos (con tildes, mayúsculas y números)', () => {
    for (const n of ['Servicio 1', 'PRODUCTO', 'Artículo 12', 'item', 'Otro', 'ab', 'Servicio A1']) assert.equal(isGenericName(n), true, n)
    for (const n of ['Examen de la vista', 'Corte de cabello', 'Servicio a domicilio']) assert.equal(isGenericName(n), false, n)
  })
  it('lista cada problema y baja el puntaje', () => {
    const q = scoreItem({ name: 'Servicio 1', description: null, category: null, price: null })
    assert.deepEqual(q.issues.map((i) => i.code).sort(), ['generic_name', 'no_category', 'no_description', 'no_price'])
    assert.equal(q.score, 10)
  })
  it('descripción muy corta cuenta menos que ninguna', () => {
    const none = scoreItem({ ...full, description: null }).score
    const short = scoreItem({ ...full, description: 'Rápido' }).score
    assert.ok(short > none && short < 100)
  })
  it('el puntaje nunca baja de 0', () => {
    const q = scoreItem({ name: 'x', description: null, category: null, price: null }, new Set(['x']))
    assert.ok(q.score >= 0)
  })
  it('detecta nombres repetidos ignorando tildes y mayúsculas', () => {
    const d = findDuplicateNames(['Limpieza dental', 'LIMPIEZA  dental', 'Examen'])
    assert.equal(d.has('limpieza dental'), true)
    assert.equal(d.has('examen'), false)
    assert.ok(scoreItem({ ...full, name: 'Limpieza Dental' }, d).issues.some((i) => i.code === 'duplicate'))
    assert.equal(scoreItem(full, d).issues.some((i) => i.code === 'duplicate'), false)
  })
  it('la IA solo trabaja con nombres claros', () => {
    assert.equal(canEnrich(full), true)
    assert.equal(canEnrich({ ...full, name: 'Servicio 3' }), false)
  })
  it('resume el negocio: promedio, nivel y cuántos están flojos', () => {
    const s = summarizeCatalog([full, { ...full, name: 'Consulta general' }, { name: 'Servicio 1', description: null, category: null, price: null }])
    assert.equal(s.total, 3)
    assert.equal(s.withIssues, 1)
    assert.equal(s.weak, 1)
    assert.equal(s.score, Math.round((100 + 100 + 10) / 3))
    assert.equal(levelFor(s.score), 'fair')
  })
  it('catálogo vacío no truena', () => {
    assert.deepEqual(summarizeCatalog([]), { total: 0, score: 0, level: 'weak', withIssues: 0, weak: 0 })
  })
})
