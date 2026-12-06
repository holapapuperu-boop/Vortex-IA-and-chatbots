// Aviso automático al cliente cuando escribe fuera del horario de atención. Puro (sin servidor) para poder probarlo.
export const DEFAULT_AFTER_HOURS_REPLY =
  '¡Hola! Gracias por escribirnos. En este momento estamos fuera de nuestro horario de atención. Recibimos tu mensaje y una persona del negocio te responderá en cuanto abramos.'

export const MAX_AFTER_HOURS_REPLY = 500

/** Cada negocio puede escribir el suyo; vacío = el texto por defecto. */
export function afterHoursText(custom: string | null | undefined): string {
  const t = custom?.replace(/\r\n/g, '\n').trim()
  return t ? t.slice(0, MAX_AFTER_HOURS_REPLY) : DEFAULT_AFTER_HOURS_REPLY
}

/** Cuánto tiempo mínimo entre dos avisos al negocio por la misma conversación. */
export const NOTIFY_MIN_INTERVAL_MS = 30 * 60_000
