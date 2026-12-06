// Turnos de WhatsApp (Baileys) en la cola persistente: reglas puras, sin acceso a datos ni a la red (ver inbox.ts y service.ts).
//
// Un "turno" son los mensajes seguidos de un cliente que el servidor de Baileys juntó (whatsapp_inbox, un mensaje por fila,
// todos con el mismo turn_id). La app reclama el turno con un candado que vence, lo atiende y lo marca terminado; si se cae
// a la mitad, el candado vence y otro intento lo retoma. Así ningún mensaje depende de que una tarea en segundo plano
// de Vercel llegue a ejecutarse.

/** Cuánto dura el candado de un turno que se está atendiendo (≥ maxDuration de la función + margen) */
export const LOCK_MS = 120_000
/** Intentos de atención antes de darlo por fallido (con la espera creciente de `retryDelayMs`, unos 40 minutos) */
export const MAX_ATTEMPTS = 8
/** Un turno que lleva más tiempo que esto sin lograr responderse ya no se contesta (sería raro responder horas después) */
export const TURN_MAX_AGE_MS = 30 * 60_000

/** Archivos pesados (Storage) */
export const MAX_STORAGE_FILE_BYTES = 10 * 1024 * 1024
export const MAX_TURN_STORAGE_BYTES = 12 * 1024 * 1024
export const MEDIA_BUCKET = 'whatsapp-media'

const DELAYS_MS = [30_000, 60_000, 120_000, 300_000, 600_000, 900_000, 900_000]

/** Espera antes del intento siguiente, tras `attempts` intentos fallidos (1, 2, 3...) */
export const retryDelayMs = (attempts: number): number => DELAYS_MS[Math.min(Math.max(attempts, 1), DELAYS_MS.length) - 1]

export type TurnDecision = { action: 'retry'; delayMs: number } | { action: 'fail'; reason: string }

/** ¿Se vuelve a intentar un turno que falló? Se rinde por demasiados intentos o por ser demasiado viejo. */
export function decideRetry(attempts: number, firstCreatedAtMs: number, nowMs: number): TurnDecision {
  if (attempts >= MAX_ATTEMPTS) return { action: 'fail', reason: `no se pudo atender tras ${attempts} intentos` }
  if (nowMs - firstCreatedAtMs > TURN_MAX_AGE_MS) return { action: 'fail', reason: 'el turno quedó demasiado viejo para responderlo' }
  return { action: 'retry', delayMs: retryDelayMs(attempts) }
}

/** Resultados de `handleInbound` que cierran el turno; el resto se reintenta. */
const FINAL_OUTCOMES = new Set(['replied', 'duplicate', 'unknown_line', 'inactive', 'paused', 'outside_hours', 'quota', 'ai_error'])
export const isFinalOutcome = (outcome: string): boolean => FINAL_OUTCOMES.has(outcome)

/** La ruta de un archivo debe ser `<id del negocio>/<nombre>`: nunca se descarga un archivo de otro negocio ni fuera de su carpeta. */
export function isOwnPath(orgId: string, path: unknown): path is string {
  if (typeof path !== 'string') return false
  const prefix = `${orgId.toLowerCase()}/`
  if (!path.toLowerCase().startsWith(prefix)) return false
  const rest = path.slice(prefix.length)
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,100}$/.test(rest) && !rest.includes('..')
}

export interface InboxTurnRow {
  organization_id: string
  wa_message_id: string
  remote_jid: string
  phone: string | null
  push_name: string | null
  wa_timestamp: number
  items: unknown
  outside_hours: boolean
  created_at: string
}

/** Cuerpo en el formato que valida `BaileysProvider.normalizeIncomingPayload` */
export interface TurnPayload {
  organization_id: string
  remote_jid: string
  phone: string | null
  push_name: string | null
  message_id: string
  message_ids: string[]
  timestamp: number
  outside_hours: boolean
  messages: Array<{ type: 'text'; data: string } | { type: 'audio' | 'image'; data: string; mimeType: string }>
}

export type FetchMedia = (orgId: string, path: string) => Promise<Buffer | null>

const noteFor = (type: 'audio' | 'image', reason: 'failed' | 'size'): string => {
  const what = type === 'audio' ? 'una nota de voz' : 'una imagen'
  return reason === 'size' ? `[El cliente envió ${what} demasiado pesada para procesarla]` : `[El cliente envió ${what}, pero no se pudo descargar]`
}

/**
 * Arma el turno a partir de sus filas. El orden y el primer mensaje son deterministas (el id del primero es el
 * `externalId` del turno: debe ser el mismo en cada reintento para que no se procese dos veces).
 * Los archivos de Storage se descargan aquí; si no se puede, el turno sigue con una nota en vez de perderse.
 */
export async function buildTurnPayload(rows: InboxTurnRow[], fetchMedia: FetchMedia): Promise<TurnPayload> {
  if (rows.length === 0) throw new Error('turno vacío')
  const ordered = [...rows].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.wa_timestamp - b.wa_timestamp || a.wa_message_id.localeCompare(b.wa_message_id))
  const first = ordered[0]
  const orgId = first.organization_id
  const messages: TurnPayload['messages'] = []
  let storageBytes = 0

  for (const row of ordered) {
    if (row.organization_id !== orgId) throw new Error('el turno mezcla negocios')
    const items = Array.isArray(row.items) ? (row.items as Record<string, unknown>[]) : []
    for (const it of items) {
      const type = it?.type
      if (type === 'text' && typeof it.data === 'string') {
        messages.push({ type: 'text', data: it.data })
      } else if ((type === 'audio' || type === 'image') && typeof it.mimeType === 'string') {
        if (it.storage_path !== undefined) {
          const declared = typeof it.bytes === 'number' ? it.bytes : 0
          if (!isOwnPath(orgId, it.storage_path)) {
            messages.push({ type: 'text', data: noteFor(type, 'failed') })
          } else if (declared > MAX_STORAGE_FILE_BYTES || storageBytes + declared > MAX_TURN_STORAGE_BYTES) {
            messages.push({ type: 'text', data: noteFor(type, 'size') })
          } else {
            const file = await fetchMedia(orgId, it.storage_path).catch(() => null)
            if (!file) messages.push({ type: 'text', data: noteFor(type, 'failed') })
            else if (file.length > MAX_STORAGE_FILE_BYTES) messages.push({ type: 'text', data: noteFor(type, 'size') })
            else {
              storageBytes += Math.max(file.length, declared)
              messages.push({ type, data: file.toString('base64'), mimeType: it.mimeType })
            }
          }
        } else if (typeof it.data === 'string' && it.data) {
          messages.push({ type, data: it.data, mimeType: it.mimeType })
        }
      }
    }
  }
  // Un turno sin nada legible igual debe poder procesarse (el asistente pide que se lo repitan)
  if (messages.length === 0) messages.push({ type: 'text', data: '[El cliente envió un mensaje que no se pudo leer]' })

  return {
    organization_id: orgId,
    remote_jid: first.remote_jid,
    phone: ordered.map((r) => r.phone).find((p) => p) ?? null,
    push_name: ordered.map((r) => r.push_name).find((n) => n) ?? null,
    message_id: first.wa_message_id,
    message_ids: ordered.map((r) => r.wa_message_id),
    timestamp: Math.max(...ordered.map((r) => r.wa_timestamp)),
    outside_hours: ordered.some((r) => r.outside_hours),
    messages,
  }
}
