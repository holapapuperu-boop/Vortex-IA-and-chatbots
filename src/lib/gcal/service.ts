import 'server-only'
import { after } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { createTokenSource } from './auth'
import { createGCalClient, type ExternalBusy, type GCalClient } from './client'
import { readServiceAccount } from './credentials'
import { syncAppointment, type SyncStore } from './sync'

let cached: { key: string; client: GCalClient } | null = null

/** Cliente de Google Calendar, o null si faltan las credenciales en Vercel (todo sigue funcionando sin Google). */
export function getGCalClient(): GCalClient | null {
  const sa = readServiceAccount(process.env)
  if (!sa) return null
  if (cached?.key !== sa.email) cached = { key: sa.email, client: createGCalClient(createTokenSource(sa)) }
  return cached.client
}

export const isGoogleConfigured = () => readServiceAccount(process.env) !== null
export const serviceAccountEmail = () => readServiceAccount(process.env)?.email ?? null

function supabaseSyncStore(): SyncStore {
  const admin = createAdminClient()
  return {
    async load(id) {
      const { data: appt } = await admin
        .from('appointments')
        .select('id, organization_id, customer_name, customer_contact, service, start_at, end_at, status, google_event_id')
        .eq('id', id).maybeSingle()
      if (!appt) return null
      const { data: org } = await admin.from('organizations').select('google_calendar_id, timezone').eq('id', appt.organization_id).maybeSingle()
      return { appt, calendarId: org?.google_calendar_id ?? null, timeZone: org?.timezone ?? 'America/El_Salvador' }
    },
    async save(id, patch) {
      const { error } = await admin.from('appointments').update(patch).eq('id', id)
      if (error) console.error('[gcal] no se pudo guardar el estado de sincronización:', error.message)
    },
  }
}

export async function runSync(appointmentId: string): Promise<void> {
  try {
    await syncAppointment({ store: supabaseSyncStore(), client: getGCalClient() }, appointmentId)
  } catch (err) {
    console.error('[gcal] error inesperado al sincronizar:', err instanceof Error ? err.message : err)
  }
}

/** Sincroniza DESPUÉS de responder (no hace esperar al cliente). Fuera de una petición se ejecuta directo. Nunca lanza. */
export function scheduleSync(appointmentId: string): void {
  if (!isGoogleConfigured()) return
  try {
    after(() => runSync(appointmentId))
  } catch {
    void runSync(appointmentId)
  }
}

/** Eventos que el dueño puso a mano en su calendario (para no agendar encima). Si Google falla o no está configurado: lista vacía. */
export async function externalBusy(calendarId: string | null | undefined, from: Date, to: Date): Promise<ExternalBusy[]> {
  const client = getGCalClient()
  if (!client || !calendarId) return []
  try {
    return await client.listBusy(calendarId, from, to)
  } catch (err) {
    console.error('[gcal] no se pudo leer el calendario; se usan solo las citas del sistema:', err instanceof Error ? err.message : err)
    return []
  }
}
