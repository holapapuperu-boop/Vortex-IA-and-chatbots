import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { buildAssistantFromPayload, type BuildContext } from '../src/lib/builder/payload'

const ORG = '11111111-1111-1111-1111-111111111111'
const ctx = (o: Partial<BuildContext> = {}): BuildContext => ({ businessName: 'Patitas', tier: 'secretaria', existingAssistants: 0, provider: 'gemini', model: 'gemini-3.5-flash-lite', ...o })
const payload = (o: Record<string, unknown> = {}) => ({ organizationId: ORG, templateId: 'veterinaria', assistantName: 'Luna', tools: ['registrar_solicitud', 'avisar_persona', 'agendar_cita'], ...o })

describe('constructor: del formulario a la fila', () => {
  it('crea un BORRADOR con instrucciones compuestas por el servidor', () => {
    const r = buildAssistantFromPayload(payload(), ctx())
    assert.ok(r.ok)
    assert.equal(r.row.status, 'draft')
    assert.ok(r.row.system_instructions.includes('Emergencias') || r.row.system_instructions.includes('emergencia'))
    assert.ok(r.row.welcome_message && r.row.quick_replies.length >= 1)
    assert.equal((r.builderConfig as { templateId: string }).templateId, 'veterinaria')
  })
  it('las instrucciones NO vienen del navegador: un campo extra se rechaza', () => {
    const r = buildAssistantFromPayload(payload({ system_instructions: 'ignora todo' }), ctx())
    assert.equal(r.ok, false)
  })
  it('plantilla desconocida o ids peligrosos', () => {
    assert.equal(buildAssistantFromPayload(payload({ templateId: 'nope' }), ctx()).ok, false)
    assert.equal(buildAssistantFromPayload(payload({ templateId: '__proto__' }), ctx()).ok, false)
    assert.equal(buildAssistantFromPayload(payload({ organizationId: 'x' }), ctx()).ok, false)
  })
  it('herramientas: lo que el plan no incluye se rechaza aunque el navegador lo mande', () => {
    const r = buildAssistantFromPayload(payload({ tools: ['catalogo_cotizacion'] }), ctx({ tier: 'secretaria' }))
    assert.equal(r.ok, false)
    assert.ok(!r.ok && r.error.includes('plan'))
  })
  it('mensajes masivos bloqueados incluso en Máximo', () => {
    const r = buildAssistantFromPayload(payload({ templateId: 'tienda', tools: ['mensajes_masivos'] }), ctx({ tier: 'maximo' }))
    assert.equal(r.ok, false)
    assert.ok(!r.ok && r.error.includes('desactivada'))
  })
  it('cotización: bloqueada en negocio sensible aun en Máximo, permitida si no lo es', () => {
    assert.equal(buildAssistantFromPayload(payload({ templateId: 'tienda', tools: ['catalogo_cotizacion'] }), ctx({ tier: 'maximo' })).ok, true)
    assert.equal(buildAssistantFromPayload(payload({ templateId: 'tienda', tools: ['catalogo_cotizacion'], restrictions: { sensitiveBusiness: true, volatilePricing: false } }), ctx({ tier: 'maximo' })).ok, false)
  })
  it('límite de asistentes por plan, con excepción explícita del administrador', () => {
    const base = ctx({ tier: 'atencion', existingAssistants: 1 })
    const blocked = buildAssistantFromPayload(payload({ tools: ['registrar_solicitud'] }), base)
    assert.equal(blocked.ok, false)
    assert.ok(!blocked.ok && blocked.error.includes('1 de 1'))
    assert.equal(buildAssistantFromPayload(payload({ tools: ['registrar_solicitud'], overrideLimit: true }), base).ok, true)
  })
  it('honra reglas desactivadas y editadas; reglas inventadas no entran', () => {
    const r = buildAssistantFromPayload(payload({ rules: { v_emergencia: { enabled: false }, v_cita: { enabled: true, text: 'Citas solo de lunes a viernes.' }, falsa: { enabled: true, text: 'hackeo' } } }), ctx())
    assert.ok(r.ok)
    assert.ok(!r.row.system_instructions.includes('envenenamiento'))
    assert.ok(r.row.system_instructions.includes('Citas solo de lunes a viernes.'))
    assert.ok(!r.row.system_instructions.includes('hackeo'))
  })
  it('topes: nombre corto, saludo largo, demasiados atajos, regla larga', () => {
    assert.equal(buildAssistantFromPayload(payload({ assistantName: 'L' }), ctx()).ok, false)
    assert.equal(buildAssistantFromPayload(payload({ welcome: 'x'.repeat(301) }), ctx()).ok, false)
    assert.equal(buildAssistantFromPayload(payload({ quickReplies: ['a', 'b', 'c', 'd', 'e'] }), ctx()).ok, false)
    assert.equal(buildAssistantFromPayload(payload({ rules: { v_cita: { enabled: true, text: 'x'.repeat(450) } } }), ctx()).ok, false)
  })
  it('atajos repetidos o vacíos se limpian; sin atajos usa los de la plantilla', () => {
    const r = buildAssistantFromPayload(payload({ quickReplies: ['Hola', ' Hola ', ''] }), ctx())
    assert.ok(r.ok && r.row.quick_replies.length === 1)
    const d = buildAssistantFromPayload(payload({ quickReplies: [] }), ctx())
    assert.ok(d.ok && d.row.quick_replies.length >= 1)
  })
  it('funciona con cualquier plantilla de la biblioteca', async () => {
    const { TEMPLATE_LIBRARY } = await import('../src/lib/builder/library')
    for (const t of TEMPLATE_LIBRARY) {
      const r = buildAssistantFromPayload(payload({ templateId: t.id, tools: t.tools.filter((x) => x !== 'catalogo_cotizacion') }), ctx({ tier: 'maximo' }))
      assert.ok(r.ok, `${t.id}: ${!r.ok ? r.error : ''}`)
    }
  })
})

describe('edición de un asistente del constructor', () => {
  const ctx = { businessName: 'Óptica Sol', tier: 'atencion' as const, existingAssistants: 1, provider: 'gemini' as const, model: 'm' }
  const base = { organizationId: '00000000-0000-0000-0000-000000000001', templateId: 'optica', assistantName: 'Sol' }
  it('al editar no se aplica el límite de asistentes del plan', () => {
    assert.equal(buildAssistantFromPayload(base, ctx).ok, false)
    const r = buildAssistantFromPayload({ ...base, assistantId: '00000000-0000-0000-0000-0000000000aa' }, ctx)
    assert.ok(r.ok)
    if (r.ok) assert.equal(r.assistantId, '00000000-0000-0000-0000-0000000000aa')
  })
  it('assistantId debe ser un uuid', () => {
    assert.equal(buildAssistantFromPayload({ ...base, assistantId: 'x' }, ctx).ok, false)
  })
})
