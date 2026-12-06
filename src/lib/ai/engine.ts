import 'server-only'
import { AIError, type ChatMessage, type MediaPart } from './types'
import { getProviderMeta } from './catalog'
import { appendToLastUserMessage, applyMediaPolicy, mediaProblemNote } from './media'
import { callProvider } from './providers'
import {
  extractHandoff,
  normalizeHistory,
  buildSystemPrompt,
  type EngineAssistant,
  type EngineKnowledgeEntry,
  type EngineOrganization,
  type HandoffContact,
  type HandoffReason,
  type RetrievedContext,
} from './prompt'

export { buildSystemPrompt, normalizeHistory, extractHandoff } from './prompt'
export type { EngineAssistant, EngineKnowledgeEntry, EngineOrganization, RetrievedContext } from './prompt'

const TIMEOUT_MS = 45_000
const MAX_OUTPUT_TOKENS = 1024

export interface GenerateInput {
  organization: EngineOrganization
  assistant: EngineAssistant
  knowledge: EngineKnowledgeEntry[]
  /** Catálogo y fragmentos de documentos relevantes a la pregunta (búsqueda); opcional */
  retrieved?: RetrievedContext
  /** Reglas de citas (solo si el negocio las tiene activas) */
  bookingPrompt?: string
  /** Historial completo; el último mensaje debe ser del usuario */
  history: ChatMessage[]
  /** Notas de voz / imágenes del último mensaje del cliente (el modelo las recibe directamente) */
  media?: MediaPart[]
}

export interface GenerateOutput {
  /** Texto limpio, sin marcadores internos */
  text: string
  /** El modelo pidió que una persona tome la conversación */
  handoff: boolean
  /** Motivo de la transferencia (null si no hubo) */
  handoffReason: HandoffReason | null
  /** Datos de contacto copiados por el modelo (sin verificar; ver chat/contact.ts) */
  handoffContact?: HandoffContact
  inputTokens: number
  outputTokens: number
  provider: string
  model: string
}

export async function generateAssistantReply(input: GenerateInput): Promise<GenerateOutput> {
  const system = buildSystemPrompt(input.organization, input.assistant, input.knowledge, input.retrieved, input.bookingPrompt)
  const history = normalizeHistory(input.history)
  const { messages, media } = applyMediaPolicy({
    multimodal: getProviderMeta(input.assistant.provider)?.multimodal === true,
    messages: history,
    media: input.media,
  })

  const call = (msgs: ChatMessage[], files: MediaPart[]) =>
    callProvider(input.assistant.provider, {
      model: input.assistant.model,
      system,
      messages: msgs,
      media: files,
      temperature: input.assistant.temperature,
      maxTokens: MAX_OUTPUT_TOKENS,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })

  let result
  try {
    result = await call(messages, media)
  } catch (err) {
    // El proveedor rechazó el archivo (formato que no entiende, audio dañado...). En vez de dejar al cliente sin respuesta,
    // se reintenta una vez sin el archivo y el asistente le pide que lo escriba o lo reenvíe.
    if (media.length > 0 && err instanceof AIError && err.code === 'invalid_request') {
      console.error('[engine] el proveedor rechazó un archivo; se reintenta sin él:', err.detail ?? err.message)
      result = await call(appendToLastUserMessage(messages, mediaProblemNote(media, 'failed')), [])
    } else {
      throw err
    }
  }

  const { text, handoff, reason, contact } = extractHandoff(result.text)
  return {
    text,
    handoff,
    handoffReason: reason,
    handoffContact: contact,
    inputTokens: result.inputTokens,
    outputTokens: result.outputTokens,
    provider: input.assistant.provider,
    model: input.assistant.model,
  }
}

/**
 * Mensaje apto para mostrar. Al cliente nunca se le muestran detalles del proveedor
 * (podrían revelar configuración interna); el administrador sí los ve.
 */
export function describeAIError(err: unknown, audience: 'client' | 'admin' = 'client'): string {
  if (!(err instanceof AIError)) return 'Ocurrió un error inesperado al generar la respuesta.'

  if (audience === 'admin') {
    return err.detail ? `${err.message} — ${err.detail}` : err.message
  }

  switch (err.code) {
    case 'not_configured':
    case 'unknown_provider':
    case 'auth':
      return 'El asistente aún no está disponible. Avisa al administrador de VORTEX para completar su configuración.'
    case 'rate_limit':
      return 'El servicio de IA está saturado en este momento. Intenta de nuevo en unos segundos.'
    case 'timeout':
      return 'El asistente tardó demasiado en responder. Intenta de nuevo.'
    case 'invalid_request':
      return 'No se pudo procesar la solicitud. Revisa el modelo configurado en el asistente.'
    default:
      return 'No se pudo obtener respuesta del asistente. Intenta de nuevo.'
  }
}
