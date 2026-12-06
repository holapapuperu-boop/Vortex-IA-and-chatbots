import 'server-only'
import { AIError, type ProviderCallInput, type ProviderResult } from './types'
import { geminiContents } from './media'
import { DEFAULT_PROVIDER_ID, PROVIDER_CATALOG, PROVIDER_IDS, getProviderMeta, type ProviderId } from './catalog'

// ============================================================
// Estado de configuración (las keys SOLO se leen aquí, en el servidor)
// ============================================================

export function getApiKey(id: ProviderId): string | null {
  const meta = getProviderMeta(id)
  if (!meta) return null
  const value = process.env[meta.envKey]?.trim()
  // Ignora los placeholders del .env.local.example
  if (!value || value.startsWith('your-')) return null
  return value
}

export function isProviderConfigured(id: string): boolean {
  return (PROVIDER_IDS as readonly string[]).includes(id) && getApiKey(id as ProviderId) !== null
}

export function configuredProviders(): Record<ProviderId, boolean> {
  return Object.fromEntries(
    PROVIDER_CATALOG.map((p) => [p.id, getApiKey(p.id) !== null])
  ) as Record<ProviderId, boolean>
}

export function getDefaultProviderId(): ProviderId {
  const fromEnv = process.env.AI_DEFAULT_PROVIDER?.trim()
  return (PROVIDER_IDS as readonly string[]).includes(fromEnv ?? '')
    ? (fromEnv as ProviderId)
    : DEFAULT_PROVIDER_ID
}

// ============================================================
// HTTP
// ============================================================

async function postJson<T extends Record<string, unknown> = Record<string, unknown>>(
  url: string,
  headers: Record<string, string>,
  body: unknown,
  signal?: AbortSignal
): Promise<T> {
  let res: Response
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal,
      cache: 'no-store',
    })
  } catch (err) {
    const name = (err as { name?: string })?.name
    if (name === 'TimeoutError' || name === 'AbortError') {
      throw new AIError('El proveedor tardó demasiado en responder', 'timeout')
    }
    throw new AIError('No se pudo conectar con el proveedor', 'provider_error', undefined, String(err))
  }

  const raw = await res.text()
  let json: { error?: string | { message?: string } } = {}
  try {
    json = JSON.parse(raw) as { error?: string | { message?: string } }
  } catch {
    /* respuesta no JSON */
  }

  if (!res.ok) {
    const apiError = json?.error
    const detail = (
      typeof apiError === 'string' ? apiError : apiError?.message ?? raw
    ).slice(0, 300)
    const code =
      res.status === 401 || res.status === 403 ? 'auth'
      : res.status === 429 ? 'rate_limit'
      : res.status === 400 || res.status === 404 || res.status === 422 ? 'invalid_request'
      : 'provider_error'
    throw new AIError(`El proveedor respondió ${res.status}`, code, res.status, detail)
  }

  return json as T
}

function requireText(text: string, detail?: string): string {
  if (!text.trim()) throw new AIError('El proveedor devolvió una respuesta vacía', 'empty_response', undefined, detail)
  return text.trim()
}

// ============================================================
// Gemini (REST generateContent)
// ============================================================

interface GeminiResponse {
  candidates?: Array<{ content?: { parts?: Array<{ text?: string }> }; finishReason?: string }>
  promptFeedback?: unknown
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number }
  [key: string]: unknown
}

async function callGemini(input: ProviderCallInput): Promise<ProviderResult> {
  const model = input.model.replace(/^models\//, '')
  const json = await postJson<GeminiResponse>(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    { 'x-goog-api-key': input.apiKey },
    {
      systemInstruction: { parts: [{ text: input.system }] },
      // Notas de voz e imágenes viajan como inlineData en el último mensaje del cliente (sin transcribir antes)
      contents: geminiContents(input.messages, input.media),
      generationConfig: { temperature: input.temperature, maxOutputTokens: input.maxTokens },
    },
    input.signal
  )

  const parts: Array<{ text?: string }> = json.candidates?.[0]?.content?.parts ?? []
  return {
    text: requireText(parts.map((p) => p.text ?? '').join(''), JSON.stringify(json.promptFeedback ?? json.candidates?.[0]?.finishReason ?? '')),
    inputTokens: json.usageMetadata?.promptTokenCount ?? 0,
    outputTokens: json.usageMetadata?.candidatesTokenCount ?? 0,
  }
}

// ============================================================
// Formato OpenAI (OpenAI, Groq, OpenRouter y cualquier compatible)
// ============================================================

interface OpenAIResponse {
  choices?: Array<{ message?: { content?: string }; finish_reason?: string }>
  usage?: { prompt_tokens?: number; completion_tokens?: number }
  [key: string]: unknown
}

function openAICompatible(opts: {
  baseUrl: string
  /** OpenAI moderno exige max_completion_tokens; el resto usa max_tokens */
  tokensParam: 'max_tokens' | 'max_completion_tokens'
  omitTemperature?: (model: string) => boolean
  extraHeaders?: Record<string, string>
}) {
  return async (input: ProviderCallInput): Promise<ProviderResult> => {
    const body: Record<string, unknown> = {
      model: input.model,
      messages: [{ role: 'system', content: input.system }, ...input.messages],
      [opts.tokensParam]: input.maxTokens,
    }
    if (!opts.omitTemperature?.(input.model)) body.temperature = input.temperature

    const json = await postJson<OpenAIResponse>(
      `${opts.baseUrl}/chat/completions`,
      { authorization: `Bearer ${input.apiKey}`, ...opts.extraHeaders },
      body,
      input.signal
    )

    return {
      text: requireText(json.choices?.[0]?.message?.content ?? '', json.choices?.[0]?.finish_reason),
      inputTokens: json.usage?.prompt_tokens ?? 0,
      outputTokens: json.usage?.completion_tokens ?? 0,
    }
  }
}

const callOpenAI = openAICompatible({
  baseUrl: 'https://api.openai.com/v1',
  tokensParam: 'max_completion_tokens',
  // Modelos de razonamiento: solo aceptan la temperatura por defecto
  omitTemperature: (model) => /^(o\d|gpt-5)/i.test(model),
})

const callGroq = openAICompatible({
  baseUrl: 'https://api.groq.com/openai/v1',
  tokensParam: 'max_tokens',
})

const callOpenRouter = openAICompatible({
  baseUrl: 'https://openrouter.ai/api/v1',
  tokensParam: 'max_tokens',
  extraHeaders: {
    'X-Title': process.env.NEXT_PUBLIC_APP_NAME ?? 'VORTEX Platform',
  },
})

// ============================================================
// Anthropic (Messages API)
// ============================================================

interface AnthropicResponse {
  content?: Array<{ type: string; text?: string }>
  stop_reason?: string
  usage?: { input_tokens?: number; output_tokens?: number }
  [key: string]: unknown
}

async function callAnthropic(input: ProviderCallInput): Promise<ProviderResult> {
  const json = await postJson<AnthropicResponse>(
    'https://api.anthropic.com/v1/messages',
    { 'x-api-key': input.apiKey, 'anthropic-version': '2023-06-01' },
    {
      model: input.model,
      max_tokens: input.maxTokens,
      system: input.system,
      messages: input.messages,
      temperature: Math.min(input.temperature, 1),
    },
    input.signal
  )

  const blocks: Array<{ type: string; text?: string }> = json.content ?? []
  return {
    text: requireText(blocks.filter((b) => b.type === 'text').map((b) => b.text ?? '').join(''), json.stop_reason),
    inputTokens: json.usage?.input_tokens ?? 0,
    outputTokens: json.usage?.output_tokens ?? 0,
  }
}

// ============================================================
// Registro
// ============================================================

const IMPLEMENTATIONS: Record<ProviderId, (input: ProviderCallInput) => Promise<ProviderResult>> = {
  gemini: callGemini,
  groq: callGroq,
  openai: callOpenAI,
  anthropic: callAnthropic,
  openrouter: callOpenRouter,
}

/** Llama al proveedor indicado. Lanza AIError si falta la key o el proveedor falla. */
export async function callProvider(
  providerId: string,
  input: Omit<ProviderCallInput, 'apiKey'>
): Promise<ProviderResult> {
  const meta = getProviderMeta(providerId)
  if (!meta) throw new AIError(`Proveedor desconocido: ${providerId}`, 'unknown_provider')

  const apiKey = getApiKey(meta.id)
  if (!apiKey) {
    throw new AIError(
      `${meta.label} no está configurado (falta la variable ${meta.envKey})`,
      'not_configured'
    )
  }

  const temperature = Math.min(Math.max(input.temperature, 0), meta.maxTemperature)
  return IMPLEMENTATIONS[meta.id]({ ...input, temperature, apiKey })
}
