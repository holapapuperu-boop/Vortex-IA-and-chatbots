import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import {
  AssistantConfigSchema,
  PLATFORM_BLOCKED_TOOLS,
  TIERS,
  TOOL_CATALOG,
  TOOL_IDS,
  allowedTools,
  canCreateAnotherAssistant,
  configFromLegacyAssistant,
  toolDenial,
  validateAssistantConfig,
} from '../src/lib/assistant-config'

const base = {
  schemaVersion: 1,
  name: 'Asistente',
  model: { provider: 'gemini', model: 'gemini-3.5-flash-lite' },
}
const free = { sensitiveBusiness: false, volatilePricing: false }

describe('AssistantConfigSchema', () => {
  it('aplica valores por defecto', () => {
    const r = AssistantConfigSchema.parse(base)
    assert.deepEqual(r.tools, [])
    assert.deepEqual(r.channels, ['web_chat'])
    assert.equal(r.limits.maxUserMessagesPerConversation, 40)
  })
  it('rechaza campos desconocidos, incluido organization_id', () => {
    assert.equal(AssistantConfigSchema.safeParse({ ...base, organization_id: 'x' }).success, false)
    assert.equal(AssistantConfigSchema.safeParse({ ...base, tools: ['hackear'] }).success, false)
  })
  it('rechaza proveedor inexistente y versión de esquema distinta', () => {
    assert.equal(AssistantConfigSchema.safeParse({ ...base, model: { provider: 'x', model: 'm' } }).success, false)
    assert.equal(AssistantConfigSchema.safeParse({ ...base, schemaVersion: 2 }).success, false)
  })
})

describe('permisos por plan', () => {
  it('Atención: solo conversación, registro y transferencia; sin citas', () => {
    const t = allowedTools('atencion', free)
    assert.deepEqual(new Set(t), new Set(['registrar_solicitud', 'avisar_persona', 'info_sucursales']))
  })
  it('Secretaria suma citas y recordatorios pero no catálogo', () => {
    const t = allowedTools('secretaria', free)
    assert.ok(t.includes('agendar_cita') && t.includes('recordatorios'))
    assert.ok(!t.includes('catalogo_cotizacion') && !t.includes('mensajes_masivos'))
  })
  it('Máximo incluye todo salvo lo que VORTEX mantiene bloqueado (mensajes masivos)', () => {
    const t = allowedTools('maximo', free)
    assert.deepEqual(new Set(t), new Set(TOOL_IDS.filter((x) => !PLATFORM_BLOCKED_TOOLS.includes(x))))
    assert.ok(!t.includes('mensajes_masivos'))
  })
  it('mensajes masivos bloqueados en TODOS los planes por política de la plataforma', () => {
    for (const tier of ['atencion', 'secretaria', 'maximo'] as const) assert.equal(toolDenial('mensajes_masivos', tier, free), 'platform_policy')
    const r = validateAssistantConfig({ ...base, tools: ['mensajes_masivos'] }, 'maximo')
    assert.equal(r.ok, false)
  })
  it('cotización bloqueada en negocio sensible o precios que fluctúan, aun en Máximo', () => {
    assert.equal(toolDenial('catalogo_cotizacion', 'maximo', { ...free, sensitiveBusiness: true }), 'sensitive_business')
    assert.equal(toolDenial('catalogo_cotizacion', 'maximo', { ...free, volatilePricing: true }), 'volatile_pricing')
    assert.ok(!allowedTools('maximo', { ...free, sensitiveBusiness: true }).includes('catalogo_cotizacion'))
    // el resto de Máximo sigue disponible
    assert.ok(allowedTools('maximo', { ...free, sensitiveBusiness: true }).includes('seguimiento'))
  })
  it('la ubicación/sucursales está en todos los planes', () => {
    for (const t of ['atencion', 'secretaria', 'maximo'] as const) {
      assert.ok(allowedTools(t, free).includes('info_sucursales'))
    }
  })
  it('varios números solo en Máximo; límites de asistentes crecientes', () => {
    assert.equal(TIERS.atencion.maxWhatsappNumbers, 1)
    assert.ok(TIERS.maximo.maxWhatsappNumbers > 1)
    assert.ok(TIERS.atencion.maxAssistants < TIERS.secretaria.maxAssistants)
    assert.ok(TIERS.secretaria.maxAssistants < TIERS.maximo.maxAssistants)
  })
  it('canCreateAnotherAssistant respeta el tope', () => {
    assert.equal(canCreateAnotherAssistant('atencion', 0), true)
    assert.equal(canCreateAnotherAssistant('atencion', 1), false)
  })
})

describe('validateAssistantConfig', () => {
  it('rechaza herramienta fuera del plan con mensaje claro', () => {
    const r = validateAssistantConfig({ ...base, tools: ['agendar_cita'] }, 'atencion')
    assert.equal(r.ok, false)
    if (!r.ok) assert.match(r.issues[0].message, /no está incluida en el plan/)
  })
  it('acepta herramienta del plan y avisa si aún no está implementada', () => {
    const r = validateAssistantConfig({ ...base, tools: ['gestionar_cita'] }, 'secretaria')
    assert.ok(r.ok)
    if (r.ok) assert.equal(r.warnings.length, 1)
    const done = validateAssistantConfig({ ...base, tools: ['agendar_cita'] }, 'secretaria')
    assert.ok(done.ok)
    if (done.ok) assert.equal(done.warnings.length, 0)
  })
  it('lo que declare la config sobre restricciones no puede saltarse el bloqueo', () => {
    const r = validateAssistantConfig(
      { ...base, tools: ['catalogo_cotizacion'], restrictions: { sensitiveBusiness: true } },
      'maximo'
    )
    assert.equal(r.ok, false)
  })
  it('errores de forma se reportan sin lanzar', () => {
    const r = validateAssistantConfig({ nope: 1 }, 'maximo')
    assert.equal(r.ok, false)
  })
})

describe('compatibilidad con asistentes actuales', () => {
  it('una fila actual produce una configuración válida en el plan más bajo', () => {
    const cfg = configFromLegacyAssistant({
      name: 'Ópti', description: null, provider: 'gemini', model: 'gemini-3.5-flash-lite',
      system_instructions: 'Sé amable', temperature: 0.4, public_chat: true,
    })
    const r = validateAssistantConfig(cfg, 'atencion')
    assert.ok(r.ok)
    if (r.ok) assert.deepEqual(r.warnings, [])
  })
  it('un asistente no público queda sin canales', () => {
    const cfg = configFromLegacyAssistant({
      name: 'X', description: null, provider: 'gemini', model: 'm',
      system_instructions: null, temperature: 0.2, public_chat: false,
    })
    assert.deepEqual(cfg.channels, [])
    assert.ok(validateAssistantConfig(cfg, 'atencion').ok)
  })
})

describe('módulo genérico', () => {
  it('no contiene vocabulario de un rubro', () => {
    const banned = /lente|mascota|óptic|optic|veterinari|restaurante|salón|salon/i
    for (const f of ['tools', 'entitlements', 'schema', 'validate', 'legacy']) {
      const src = readFileSync(`src/lib/assistant-config/${f}.ts`, 'utf8')
      assert.equal(banned.test(src), false, `${f}.ts contiene vocabulario de un rubro`)
    }
  })
  it('todas las herramientas del catálogo tienen su id', () => {
    for (const id of TOOL_IDS) assert.equal(TOOL_CATALOG[id].id, id)
  })
})
