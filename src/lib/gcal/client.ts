// Cliente mínimo de Google Calendar (REST). `fetch` y el token se inyectan para poder probarlo sin red.
import { GoogleError, type Fetch, type TokenSource } from './auth'
import type { GEventBody } from './event'

const BASE = 'https://www.googleapis.com/calendar/v3/calendars'
export interface ExternalBusy { start: Date; end: Date }

export interface GCalClient {
  insertEvent(calendarId: string, body: GEventBody): Promise<string>
  patchEvent(calendarId: string, eventId: string, body: GEventBody): Promise<void>
  deleteEvent(calendarId: string, eventId: string): Promise<void>
  /** Eventos AJENOS a VORTEX (los que el dueño puso a mano) que ocupan tiempo entre dos fechas */
  listBusy(calendarId: string, from: Date, to: Date): Promise<ExternalBusy[]>
  /** Verifica que el calendario existe y está compartido con la cuenta de servicio */
  check(calendarId: string): Promise<void>
}

const friendly = (status: number, detail: string): string => {
  if (status === 404) return 'No encuentro ese calendario. Revisa el ID y que esté compartido con la cuenta de servicio (permiso "Hacer cambios en eventos").'
  if (status === 403) return 'La cuenta de servicio no tiene permiso para este calendario o la API de Google Calendar no está habilitada en el proyecto de Google Cloud.'
  if (status === 401) return 'Google rechazó las credenciales.'
  return `Google respondió ${status}${detail ? `: ${detail}` : ''}`
}

export function createGCalClient(tokens: TokenSource, f: Fetch = fetch): GCalClient {
  async function call(method: string, url: string, body?: unknown, okStatuses: number[] = []): Promise<unknown> {
    const res = await f(url, {
      method,
      headers: { authorization: `Bearer ${await tokens.get()}`, ...(body ? { 'content-type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(8000),
    })
    if (res.ok || okStatuses.includes(res.status)) return res.status === 204 ? null : await res.json().catch(() => null)
    const j = (await res.json().catch(() => null)) as { error?: { message?: string } } | null
    throw new GoogleError(friendly(res.status, j?.error?.message ?? ''), res.status)
  }
  const cal = (id: string) => `${BASE}/${encodeURIComponent(id)}`

  return {
    async insertEvent(calendarId, body) {
      const j = (await call('POST', `${cal(calendarId)}/events`, body)) as { id?: string } | null
      if (!j?.id) throw new GoogleError('Google no devolvió el id del evento', 502)
      return j.id
    },
    async patchEvent(calendarId, eventId, body) {
      await call('PATCH', `${cal(calendarId)}/events/${encodeURIComponent(eventId)}`, body)
    },
    async deleteEvent(calendarId, eventId) {
      await call('DELETE', `${cal(calendarId)}/events/${encodeURIComponent(eventId)}`, undefined, [404, 410]) // ya no existe = listo
    },
    async check(calendarId) {
      await call('GET', `${cal(calendarId)}/events?maxResults=1`)
    },
    async listBusy(calendarId, from, to) {
      const out: ExternalBusy[] = []
      let pageToken = ''
      for (let page = 0; page < 4; page++) {
        const q = new URLSearchParams({ timeMin: from.toISOString(), timeMax: to.toISOString(), singleEvents: 'true', maxResults: '250', fields: 'nextPageToken,items(status,transparency,start,end,extendedProperties)' })
        if (pageToken) q.set('pageToken', pageToken)
        const j = (await call('GET', `${cal(calendarId)}/events?${q}`)) as {
          nextPageToken?: string
          items?: { status?: string; transparency?: string; start?: { dateTime?: string }; end?: { dateTime?: string }; extendedProperties?: { private?: Record<string, string> } }[]
        } | null
        for (const e of j?.items ?? []) {
          if (e.status === 'cancelled' || e.transparency === 'transparent') continue // cancelado o "disponible"
          if (e.extendedProperties?.private?.vortexAppointmentId) continue // las nuestras ya cuentan en la base
          if (!e.start?.dateTime || !e.end?.dateTime) continue // de día completo: no bloquean horarios
          out.push({ start: new Date(e.start.dateTime), end: new Date(e.end.dateTime) })
        }
        if (!j?.nextPageToken) break
        pageToken = j.nextPageToken
      }
      return out
    },
  }
}
