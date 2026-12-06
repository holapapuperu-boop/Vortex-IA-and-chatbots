// Nivel de plan de un negocio. Puro.
import { isTierId } from '../assistant-config/entitlements'
import type { TierId } from '../assistant-config/tools'

/** Por si la columna `plans.tier` (migración 007) aún no existe: se deduce del nombre de los planes iniciales. */
const BY_NAME: Record<string, TierId> = { basico: 'atencion', profesional: 'secretaria', empresa: 'maximo' }
const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()

/** Nivel del negocio; sin plan reconocible se usa el más bajo (nunca se regala más de lo contratado). */
export function resolveTier(plan: { tier?: string | null; name?: string | null } | null | undefined): TierId {
  if (plan?.tier && isTierId(plan.tier)) return plan.tier
  return BY_NAME[fold(plan?.name ?? '')] ?? 'atencion'
}
