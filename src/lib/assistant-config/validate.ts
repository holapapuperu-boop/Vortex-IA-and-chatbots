// Validación de una configuración contra el plan del negocio (pura, sin base de datos).
import { AssistantConfigSchema, type AssistantConfig } from './schema'
import { TIERS, toolDenial, type ToolDenial } from './entitlements'
import { TOOL_CATALOG } from './tools'
import type { TierId } from './tools'

export interface ConfigIssue {
  path: string
  message: string
}

const DENIAL_TEXT: Record<ToolDenial, string> = {
  plan: 'no está incluida en el plan del negocio',
  sensitive_business: 'está bloqueada para negocios sensibles',
  volatile_pricing: 'está bloqueada cuando los precios fluctúan',
  platform_policy: 'está desactivada por ahora (WhatsApp no oficial: los envíos masivos pueden bloquear el número)',
}

export type ConfigValidation =
  | { ok: true; config: AssistantConfig; warnings: ConfigIssue[] }
  | { ok: false; issues: ConfigIssue[] }

/**
 * 1) forma (zod, campos desconocidos rechazados); 2) permisos: herramientas y canales según el plan.
 * Lo que diga el modelo de IA o el navegador no cambia el resultado: solo cuentan plan y restricciones.
 */
export function validateAssistantConfig(input: unknown, tier: TierId): ConfigValidation {
  const parsed = AssistantConfigSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    }
  }
  const config = parsed.data
  const issues: ConfigIssue[] = []
  const warnings: ConfigIssue[] = []

  for (const tool of new Set(config.tools)) {
    const denial = toolDenial(tool, tier, config.restrictions)
    if (denial) {
      issues.push({ path: 'tools', message: `"${TOOL_CATALOG[tool].label}" ${DENIAL_TEXT[denial]}.` })
    } else if (!TOOL_CATALOG[tool].implemented) {
      warnings.push({ path: 'tools', message: `"${TOOL_CATALOG[tool].label}" aún no está disponible en el Engine.` })
    }
  }
  if (issues.length > 0) return { ok: false, issues }
  return { ok: true, config, warnings }
}

export function canCreateAnotherAssistant(tier: TierId, currentCount: number): boolean {
  return currentCount < TIERS[tier].maxAssistants
}
