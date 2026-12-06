import { z } from 'zod'

export const MAX_MESSAGE_CHARS = 1000
/** Tope de mensajes del cliente por conversación (control de costos y abuso). */
export const MAX_USER_MESSAGES_PER_CONVERSATION = 40
/** Cuántos mensajes recientes se envían al modelo como contexto. */
export const HISTORY_WINDOW = 20
/** Tamaño máximo del cuerpo de la petición, en caracteres. */
export const MAX_BODY_CHARS = 8_000

/** 32 bytes aleatorios en base64url = 43 caracteres. */
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/

export const SlugSchema = z
  .string()
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Negocio inválido')

export const ChatRequestSchema = z
  .object({
    message: z
      .string({ required_error: 'Escribe un mensaje' })
      .trim()
      .min(1, 'Escribe un mensaje')
      .max(MAX_MESSAGE_CHARS, `El mensaje es muy largo (máx. ${MAX_MESSAGE_CHARS} caracteres)`),
    conversationId: z.string().uuid('Conversación inválida').optional(),
    sessionToken: z.string().regex(TOKEN_PATTERN, 'Sesión inválida').optional(),
  })
  .strict()
  .refine((d) => (d.conversationId === undefined) === (d.sessionToken === undefined), {
    message: 'Sesión inválida',
  })

export type ChatRequest = z.infer<typeof ChatRequestSchema>

/** Mismo formato que la restricción de la base de datos (migración 011). */
export const PHONE_PATTERN = /^\+?[0-9][0-9 ()-]{5,19}$/
const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

const emptyToUndefined = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v)

/** Datos de contacto que deja el cliente cuando una persona debe darle seguimiento. */
export const LeadRequestSchema = z
  .object({
    conversationId: z.string().uuid('Conversación inválida'),
    sessionToken: z.string().regex(TOKEN_PATTERN, 'Sesión inválida'),
    name: z.string({ required_error: 'Escribe tu nombre' }).trim().min(1, 'Escribe tu nombre').max(120, 'El nombre es muy largo'),
    phone: z.preprocess(emptyToUndefined, z.string().trim().regex(PHONE_PATTERN, 'Teléfono inválido').optional()),
    email: z.preprocess(emptyToUndefined, z.string().trim().max(200, 'Correo muy largo').regex(EMAIL_PATTERN, 'Correo inválido').optional()),
    note: z.preprocess(emptyToUndefined, z.string().trim().max(500, 'La nota es muy larga (máx. 500 caracteres)').optional()),
  })
  .strict()
  .refine((d) => d.phone !== undefined || d.email !== undefined, { message: 'Déjanos un teléfono o un correo para contactarte' })

export type LeadRequest = z.infer<typeof LeadRequestSchema>

export interface LeadSuccessBody {
  saved: true
}

export type ChatErrorCode =
  | 'invalid_request'
  | 'not_found'
  | 'invalid_session'
  | 'rate_limited'
  | 'conversation_limit'
  | 'unavailable'
  | 'ai_error'
  | 'no_handoff'
  | 'server_error'

export interface ChatSuccessBody {
  reply: string
  handoff: boolean
  conversationId: string
  /** Solo se devuelve al crear la conversación; el cliente debe guardarlo en memoria. */
  sessionToken?: string
  /** Teléfono público del negocio, para ofrecerlo cuando una persona debe tomar el caso. */
  contactPhone?: string | null
  /** true si los datos de contacto del cliente ya quedaron guardados (los dio en la conversación) */
  leadSaved?: boolean
}

export interface ChatErrorBody {
  error: string
  code: ChatErrorCode
  contactPhone?: string | null
}
