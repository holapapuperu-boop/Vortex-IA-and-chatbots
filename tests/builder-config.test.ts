import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseBuilderConfig } from '../src/lib/builder/config'
import { buildAssistantFromPayload } from '../src/lib/builder/payload'

test('lo que el constructor guarda se puede volver a leer (ida y vuelta)', () => {
  const ok = buildAssistantFromPayload(
    { organizationId: '00000000-0000-0000-0000-000000000001', templateId: 'optica', assistantName: 'Sol', tone: 'cercano', custom: [{ group: 'tono', text: 'Habla de vos' }], notes: 'Cerrado en feriados', tools: ['registrar_solicitud'] },
    { businessName: 'Óptica Sol', tier: 'atencion', existingAssistants: 0, provider: 'gemini', model: 'm' },
  )
  assert.ok(ok.ok)
  if (ok.ok) {
    const back = parseBuilderConfig(ok.builderConfig)
    assert.equal(back?.templateId, 'optica')
    assert.equal(back?.tone, 'cercano')
    assert.deepEqual(back?.custom, [{ group: 'tono', text: 'Habla de vos' }])
    assert.deepEqual(back?.tools, ['registrar_solicitud'])
  }
})

test('configuración dañada, de otra versión o con plantilla desconocida → null; reglas que ya no existen se descartan', () => {
  assert.equal(parseBuilderConfig(null), null)
  assert.equal(parseBuilderConfig({ v: 2, templateId: 'optica' }), null)
  assert.equal(parseBuilderConfig({ v: 1, templateId: 'inventada' }), null)
  const c = parseBuilderConfig({ v: 1, templateId: 'optica', rules: { 'regla-vieja': { enabled: false } } })
  assert.deepEqual(c?.rules, {})
})
