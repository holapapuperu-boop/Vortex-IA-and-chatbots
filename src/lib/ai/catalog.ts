/**
 * Catálogo de proveedores de IA — metadatos SEGUROS para el navegador.
 * Aquí no hay API keys ni llamadas HTTP (eso vive en providers.ts, solo servidor).
 *
 * Para agregar un proveedor nuevo:
 *   1. Agrégalo a PROVIDER_IDS y a PROVIDER_CATALOG.
 *   2. Impleméntalo en providers.ts (si habla el formato OpenAI basta con openAICompatible()).
 *   3. Define su variable de entorno (envKey) en .env.local / Vercel.
 *
 * Los nombres de modelo son editables por asistente: los proveedores retiran
 * modelos con frecuencia, así que revisa su documentación si uno deja de funcionar.
 */

export const PROVIDER_IDS = ['gemini', 'groq', 'openai', 'anthropic', 'openrouter'] as const
export type ProviderId = (typeof PROVIDER_IDS)[number]

export interface ProviderMeta {
  id: ProviderId
  label: string
  /** Variable de entorno que contiene la API key */
  envKey: string
  /** Dónde se crea la API key */
  keyUrl: string
  defaultModel: string
  suggestedModels: string[]
  /** Máxima temperatura que acepta el proveedor */
  maxTemperature: number
  hint: string
  /** Entiende notas de voz e imágenes directamente (sin transcribir antes). Solo Gemini por ahora. */
  multimodal?: boolean
}

export const PROVIDER_CATALOG: ProviderMeta[] = [
  {
    id: 'gemini',
    label: 'Google Gemini',
    envKey: 'GEMINI_API_KEY',
    keyUrl: 'https://aistudio.google.com/apikey',
    // Google retira modelos seguido (gemini-2.5-flash ya responde 404): revisar https://ai.google.dev/gemini-api/docs/deprecations
    defaultModel: 'gemini-3.5-flash-lite',
    suggestedModels: ['gemini-3.5-flash-lite', 'gemini-3.6-flash', 'gemini-3.8-flash'],
    maxTemperature: 2,
    multimodal: true,
    hint: 'Tiene capa gratuita; buena opción para empezar.',
  },
  {
    id: 'groq',
    label: 'Groq',
    envKey: 'GROQ_API_KEY',
    keyUrl: 'https://console.groq.com/keys',
    defaultModel: 'llama-3.3-70b-versatile',
    suggestedModels: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant'],
    maxTemperature: 2,
    hint: 'Muy rápido, modelos abiertos (Llama).',
  },
  {
    id: 'openai',
    label: 'OpenAI (ChatGPT)',
    envKey: 'OPENAI_API_KEY',
    keyUrl: 'https://platform.openai.com/api-keys',
    defaultModel: 'gpt-4o-mini',
    suggestedModels: ['gpt-4o-mini', 'gpt-4o'],
    maxTemperature: 2,
    hint: 'Los modelos de razonamiento (o1, o3, gpt-5…) ignoran la temperatura.',
  },
  {
    id: 'anthropic',
    label: 'Anthropic (Claude)',
    envKey: 'ANTHROPIC_API_KEY',
    keyUrl: 'https://console.anthropic.com/settings/keys',
    defaultModel: 'claude-haiku-5-5',
    suggestedModels: ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5'],
    maxTemperature: 1,
    hint: 'Excelente para seguir instrucciones largas.',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    envKey: 'OPENROUTER_API_KEY',
    keyUrl: 'https://openrouter.ai/keys',
    defaultModel: 'openrouter/auto',
    suggestedModels: ['openrouter/auto'],
    maxTemperature: 2,
    hint: 'Una sola key para cientos de modelos (formato: proveedor/modelo).',
  },
]

export const DEFAULT_PROVIDER_ID: ProviderId = 'gemini'

export function getProviderMeta(id: string): ProviderMeta | undefined {
  return PROVIDER_CATALOG.find((p) => p.id === id)
}
