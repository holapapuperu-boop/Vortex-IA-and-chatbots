'use server'

// Configuración de citas de un negocio. SOLO administradores de VORTEX (se verifica en el servidor).
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import type { ActionResult } from '@/lib/auth/actions'
import { parseBookingForm } from '@/lib/booking/form'
import { createAdminClient } from '@/lib/supabase/admin'
import { requirePlatformAdmin } from './require-admin'

export async function saveBookingSettingsAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  if (!(await requirePlatformAdmin())) return { success: false, error: 'Solo los administradores de VORTEX pueden hacer esto' }
  const orgId = z.string().uuid().safeParse(formData.get('organization_id'))
  if (!orgId.success) return { success: false, error: 'Negocio inválido' }
  const parsed = parseBookingForm((n) => { const v = formData.get(n); return typeof v === 'string' ? v : null })
  if (!parsed.ok) return { success: false, error: parsed.error }

  const { error } = await createAdminClient().from('organizations').update({ booking_settings: parsed.settings as never }).eq('id', orgId.data)
  if (error) {
    if (error.code === '42703') return { success: false, error: 'Falta aplicar la migración 019_booking.sql en Supabase.' }
    return { success: false, error: 'No se pudo guardar la configuración.' }
  }
  revalidatePath(`/dashboard/clients/${orgId.data}`)
  return { success: true }
}
