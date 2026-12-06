import 'server-only'
import { PROVIDER_CATALOG } from './catalog'
import { configuredProviders } from './providers'
import type { ProviderOption } from '@/components/portal/assistant-form'

/** Opciones de proveedor para los formularios. Solo expone si hay key (true/false), nunca la key. */
export function buildProviderOptions(): ProviderOption[] {
  const configured = configuredProviders()
  return PROVIDER_CATALOG.map((p) => ({
    id: p.id,
    label: p.label,
    configured: configured[p.id],
    envKey: p.envKey,
    defaultModel: p.defaultModel,
    suggestedModels: p.suggestedModels,
    maxTemperature: p.maxTemperature,
    hint: p.hint,
  }))
}
