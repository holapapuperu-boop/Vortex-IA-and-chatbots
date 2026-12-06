export type ChatRole = 'user' | 'assistant'

export interface ChatMessage {
  role: ChatRole
  content: string
}

/** Nota de voz o imagen que el cliente mandó; se entrega al modelo tal cual (sin transcribir antes). */
export interface MediaPart {
  type: 'audio' | 'image'
  /** Tipo MIME sin parámetros (audio/ogg, image/jpeg...) */
  mimeType: string
  /** Contenido en base64 */
  data: string
}

export interface ProviderCallInput {
  apiKey: string
  model: string
  system: string
  messages: ChatMessage[]
  temperature: number
  maxTokens: number
  /** Archivos del ÚLTIMO mensaje del usuario (solo proveedores multimodales; ver ai/media.ts) */
  media?: MediaPart[]
  signal?: AbortSignal
}

export interface ProviderResult {
  text: string
  inputTokens: number
  outputTokens: number
}

export type AIErrorCode =
  | 'not_configured'
  | 'unknown_provider'
  | 'auth'
  | 'rate_limit'
  | 'invalid_request'
  | 'provider_error'
  | 'timeout'
  | 'empty_response'

export class AIError extends Error {
  constructor(
    message: string,
    public readonly code: AIErrorCode,
    public readonly status?: number,
    /** Detalle crudo del proveedor. Solo para logs y la vista de administrador. */
    public readonly detail?: string
  ) {
    super(message)
    this.name = 'AIError'
  }
}
