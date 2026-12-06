// Sincroniza UNA cita con el Google Calendar del negocio. Núcleo sin servidor: el acceso a datos y a Google se inyectan.
import { GoogleError } from './auth'
import type { GCalClient } from './client'
import { toGoogleEvent, type ApptForEvent } from './event'

export interface SyncStore {
  load(appointmentId: string): Promise<{ appt: ApptForEvent & { organization_id: string; google_event_id: string | null }; calendarId: string | null; timeZone: string } | null>
  save(appointmentId: string, patch: { google_event_id?: string | null; google_sync_error: string | null }): Promise<void>
}

export type SyncResult = 'skipped' | 'created' | 'updated' | 'deleted' | 'failed'

export async function syncAppointment(deps: { store: SyncStore; client: GCalClient | null }, appointmentId: string): Promise<SyncResult> {
  const { store, client } = deps
  const row = await store.load(appointmentId)
  if (!row || !client || !row.calendarId) return 'skipped' // sin credenciales o sin calendario del negocio: nada que hacer
  const { appt, calendarId, timeZone } = row
  try {
    if (appt.status === 'cancelled') {
      if (!appt.google_event_id) return 'skipped'
      await client.deleteEvent(calendarId, appt.google_event_id)
      await store.save(appointmentId, { google_event_id: null, google_sync_error: null })
      return 'deleted'
    }
    const body = toGoogleEvent(appt, timeZone)
    if (appt.google_event_id) {
      try {
        await client.patchEvent(calendarId, appt.google_event_id, body)
        await store.save(appointmentId, { google_sync_error: null })
        return 'updated'
      } catch (err) {
        if (!(err instanceof GoogleError) || (err.status !== 404 && err.status !== 410)) throw err
        // el dueño borró el evento a mano: se vuelve a crear
      }
    }
    const id = await client.insertEvent(calendarId, body)
    await store.save(appointmentId, { google_event_id: id, google_sync_error: null })
    return 'created'
  } catch (err) {
    const msg = (err instanceof Error ? err.message : String(err)).slice(0, 250)
    try { await store.save(appointmentId, { google_sync_error: msg }) } catch { /* el aviso de error nunca debe romper nada */ }
    return 'failed'
  }
}
