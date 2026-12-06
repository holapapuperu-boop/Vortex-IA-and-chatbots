'use server'

// Conexión de un negocio con su Google Calendar. SOLO administradores de VORTEX (se verifica en el servidor).
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import type { ActionResult } from '@/lib/auth/actions'
import { parseCalendarId } from '@/lib/gcal/calendar-id'
import { getGCalClient, scheduleSync } from '@/lib/gcal/service'
import { createAdminClient } from '@/lib/supabase/admin'
import { requirePlatformAdmin } from './require-admin'

const NOT_ADMIN = { success: false as const, error: 'Solo los administradores de VORTEX pueden hacer esto' }

export async function saveGoogleCalendarAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  if (!(await requirePlatformAdmin())) return NOT_ADMIN
  const orgId = z.string().uuid().safeParse(formData.get('organization_id'))
  if (!orgId.success) return { success: false, error: 'Negocio inválido' }
  const cal = parseCalendarId(String(formData.get('calendar_id') ?? ''))
  if (!cal.ok) return { success: false, error: cal.error }

  const admin = createAdminClient()
  const { error } = await admin.from('organizations').update({ google_calendar_id: cal.id }).eq('id', orgId.data)
  if (error) {
    if (error.code === '42703') return { success: false, error: 'Falta aplicar la migración 020_google_calendar.sql en Supabase.' }
    return { success: false, error: 'No se pudo guardar el calendario.' }
  }
  // Al conectar, las citas futuras que aún no están en el calendario se envían (hasta 100)
  if (cal.id) {
    const { data: upcoming } = await admin.from('appointments').select('id').eq('organization_id', orgId.data)
      .in('status', ['pending', 'confirmed']).is('google_event_id', null).gte('start_at', new Date().toISOString()).limit(100)
    for (const a of upcoming ?? []) scheduleSync(a.id)
  }
  revalidatePath(`/dashboard/clients/${orgId.data}`)
  return { success: true }
}

/** Comprueba que Google acepta las credenciales y que el calendario está compartido con la cuenta de servicio. */
export async function testGoogleCalendarAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  if (!(await requirePlatformAdmin())) return NOT_ADMIN
  const orgId = z.string().uuid().safeParse(formData.get('organization_id'))
  if (!orgId.success) return { success: false, error: 'Negocio inválido' }
  const client = getGCalClient()
  if (!client) return { success: false, error: 'Faltan las credenciales de Google en Vercel (GOOGLE_SERVICE_ACCOUNT_JSON). Mira docs/DESPLIEGUE-VERCEL.md → "Google Calendar".' }
  const { data: org } = await createAdminClient().from('organizations').select('google_calendar_id').eq('id', orgId.data).maybeSingle()
  if (!org?.google_calendar_id) return { success: false, error: 'Primero guarda el ID del calendario.' }
  try {
    await client.check(org.google_calendar_id)
    return { success: true }
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'No se pudo conectar con Google.' }
  }
}
