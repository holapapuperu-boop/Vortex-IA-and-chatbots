// Qué incluye cada nivel de plan (datos puros). Los PRECIOS siguen viviendo en la tabla `plans`;
// aquí solo se define qué puede hacer un asistente. Los números son valores iniciales editables.
import { TIER_IDS, TOOL_CATALOG, TOOL_IDS, type TierId, type ToolId } from './tools'

export interface TierEntitlements {
  id: TierId
  label: string
  /** Asistentes por negocio */
  maxAssistants: number
  /** Números de WhatsApp conectados por negocio */
  maxWhatsappNumbers: number
}

export const TIERS: Record<TierId, TierEntitlements> = {
  atencion: { id: 'atencion', label: 'Atención', maxAssistants: 1, maxWhatsappNumbers: 1 },
  secretaria: { id: 'secretaria', label: 'Secretaria', maxAssistants: 2, maxWhatsappNumbers: 1 },
  maximo: { id: 'maximo', label: 'Máximo', maxAssistants: 5, maxWhatsappNumbers: 5 },
}

const rank = (t: TierId) => TIER_IDS.indexOf(t)

export function isTierId(value: unknown): value is TierId {
  return typeof value === 'string' && (TIER_IDS as readonly string[]).includes(value)
}

export interface BusinessRestrictions {
  /** Negocio donde una cotización automática es riesgosa (por ejemplo, atención de salud). */
  sensitiveBusiness: boolean
  /** Precios que cambian seguido (no se pueden cotizar automáticamente). */
  volatilePricing: boolean
}

export type ToolDenial = 'plan' | 'sensitive_business' | 'volatile_pricing' | 'platform_policy'

/**
 * Herramientas que VORTEX mantiene BLOQUEADAS en todos los planes (decisión del 26-nov-2026).
 * Mensajes masivos: el primer proveedor de WhatsApp (Baileys, no oficial) puede perder el número del cliente por envíos
 * masivos. Se reabre quitándola de aquí cuando el negocio use un proveedor oficial (Twilio / Meta Cloud API).
 */
export const PLATFORM_BLOCKED_TOOLS: readonly ToolId[] = ['mensajes_masivos']

/** Por qué una herramienta NO está permitida (null = permitida). */
export function toolDenial(tool: ToolId, tier: TierId, restrictions: BusinessRestrictions): ToolDenial | null {
  const def = TOOL_CATALOG[tool]
  if (PLATFORM_BLOCKED_TOOLS.includes(tool)) return 'platform_policy'
  if (rank(tier) < rank(def.minTier)) return 'plan'
  if (def.blockedForSensitiveBusiness && restrictions.sensitiveBusiness) return 'sensitive_business'
  if (def.blockedForVolatilePricing && restrictions.volatilePricing) return 'volatile_pricing'
  return null
}

export function allowedTools(tier: TierId, restrictions: BusinessRestrictions): ToolId[] {
  return TOOL_IDS.filter((t) => toolDenial(t, tier, restrictions) === null)
}
