// Notas de voz e imágenes del cliente (puro: sin red ni claves, para poder probarlo).
//
// Gemini recibe el archivo tal cual, como `inlineData` en el último mensaje del cliente, sin transcribir antes.
// Los demás proveedores no entienden audio ni imágenes: el asistente recibe una nota de texto que lo explica,
// para que le diga al cliente que lo escriba en vez de responder como si no hubiera pasado nada.
import type { ChatMessage, MediaPart } from './types'

/** Etiqueta que queda en el historial (los archivos no se guardan; solo el último mensaje los lleva al modelo). */
export const mediaTag = (type: MediaPart['type']): string => (type === 'audio' ? '[Nota de voz]' : '[Imagen]')

const noun = (type: MediaPart['type']) => (type === 'audio' ? 'una nota de voz' : 'una imagen')

export type MediaProblem = 'unsupported' | 'failed'

/** Texto que reemplaza a un archivo que el modelo no pudo recibir. */
export function mediaProblemNote(media: MediaPart[], why: MediaProblem): string {
  const lines = media.map((m) =>
    why === 'unsupported'
      ? `[El cliente envió ${noun(m.type)}, que este asistente no puede ${m.type === 'audio' ? 'escuchar' : 'ver'}. Pídele amablemente que escriba su consulta.]`
      : `[El cliente envió ${noun(m.type)}, pero no se pudo procesar. Pídele amablemente que lo escriba o lo reenvíe.]`
  )
  return lines.join('\n')
}

/** Agrega texto al último mensaje del usuario (copia: no modifica el historial recibido). */
export function appendToLastUserMessage(messages: ChatMessage[], extra: string): ChatMessage[] {
  if (!extra) return messages
  const out = messages.map((m) => ({ ...m }))
  const last = out[out.length - 1]
  if (last && last.role === 'user') last.content = `${last.content}\n${extra}`
  return out
}

/**
 * Decide qué se le manda al modelo: con un proveedor multimodal, los archivos; sin él, una nota de texto.
 * `media` devuelto = lo que sí se adjunta.
 */
export function applyMediaPolicy(p: { multimodal: boolean; messages: ChatMessage[]; media?: MediaPart[] }): { messages: ChatMessage[]; media: MediaPart[] } {
  const media = p.media ?? []
  if (media.length === 0) return { messages: p.messages, media: [] }
  if (p.multimodal) return { messages: p.messages, media }
  return { messages: appendToLastUserMessage(p.messages, mediaProblemNote(media, 'unsupported')), media: [] }
}

type GeminiPart = { text: string } | { inlineData: { mimeType: string; data: string } }

/** Contenido de la petición a Gemini: el historial en texto y, en el último mensaje del usuario, los archivos como `inlineData`. */
export function geminiContents(messages: ChatMessage[], media: MediaPart[] = []): { role: 'user' | 'model'; parts: GeminiPart[] }[] {
  return messages.map((m, i) => {
    const parts: GeminiPart[] = [{ text: m.content }]
    if (media.length > 0 && i === messages.length - 1 && m.role === 'user') {
      for (const f of media) parts.push({ inlineData: { mimeType: f.mimeType, data: f.data } })
    }
    return { role: m.role === 'assistant' ? 'model' : 'user', parts }
  })
}
