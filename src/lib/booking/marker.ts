// Marcador que el modelo escribe cuando ya tiene TODOS los datos de una cita: [[CITA: servicio=...; fecha=2026-12-02; hora=15:00; nombre=...; telefono=...]]
// El texto del cliente y del modelo no son confiables: se valida la forma y el servidor decide todo lo demás. Puro.

export interface BookingRequest {
  service: string | null
  date: string
  time: string
  name: string | null
  phone: string | null
}

const MARKER = /\[\[\s*CITA\s*[:=]?([^\]\n]{0,400})\]\]/giu
const DATE = /^\d{4}-\d{2}-\d{2}$/
const TIME = /^([01]?\d|2[0-3]):[0-5]\d$/
const oneLine = (s: string) => s.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim()

export interface ExtractedBooking {
  /** Texto sin ningún marcador (siempre, aunque el marcador fuera inválido) */
  text: string
  /** Primera solicitud con forma válida; null si no había o era inválida */
  request: BookingRequest | null
  /** Había un marcador (válido o no) */
  hadMarker: boolean
}

export function extractBooking(raw: string): ExtractedBooking {
  const matches = [...raw.matchAll(MARKER)]
  const text = raw.replace(MARKER, '').replace(/[ \t]+\n/g, '\n').trim()
  if (matches.length === 0) return { text, request: null, hadMarker: false }
  const fields: Record<string, string> = {}
  for (const part of (matches[0][1] ?? '').split(';')) {
    const i = part.indexOf('=')
    if (i < 1) continue
    fields[part.slice(0, i).trim().toLowerCase()] = oneLine(part.slice(i + 1))
  }
  const date = fields.fecha ?? ''
  const time = (fields.hora ?? '').replace(/^(\d):/, '0$1:')
  if (!DATE.test(date) || !TIME.test(fields.hora ?? '')) return { text, request: null, hadMarker: true }
  const name = (fields.nombre ?? '').slice(0, 80) || null
  const phone = (fields.telefono ?? fields.contacto ?? '').slice(0, 30) || null
  return { text, request: { service: (fields.servicio ?? '').slice(0, 120) || null, date, time, name, phone }, hadMarker: true }
}
