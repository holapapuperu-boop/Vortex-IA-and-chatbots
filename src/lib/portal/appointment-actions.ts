'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { scheduleSync } from '@/lib/gcal/service'

const Schema = z.object({
  appointment_id: z.string().uuid(),
  status: z.enum(['confirmed', 'cancelled', 'completed']),
})

/** Estados que se pueden alcanzar desde cada uno (una cita cancelada o completada ya no cambia). */
const FROM: Record<'confirmed' | 'cancelled' | 'completed', string[]> = {
  confirmed: ['pending'],
  cancelled: ['pending', 'confirmed'],
  completed: ['confirmed'],
}

/**
 * El negocio confirma, cancela o completa una cita. Se escribe con la clave de servidor DESPUÉS de comprobar
 * que la cita es de su negocio y que el usuario es miembro activo con rol de gestión.
 */
export async function setAppointmentStatusAction(formData: FormData): Promise<void> {
  const parsed = Schema.safeParse({ appointment_id: formData.get('appointment_id'), status: formData.get('status') })
  if (!parsed.success) return

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return

  const admin = createAdminClient()
  const { data: appt } = await admin.from('appointments').select('id, organization_id').eq('id', parsed.data.appointment_id).maybeSingle()
  if (!appt) return

  const { data: profile } = await supabase.from('profiles').select('platform_role').eq('id', user.id).single()
  if (profile?.platform_role !== 'admin') {
    const { data: member } = await supabase
      .from('organization_members').select('role')
      .eq('user_id', user.id).eq('organization_id', appt.organization_id).eq('status', 'active').maybeSingle()
    if (!member || !['owner', 'manager', 'staff'].includes(member.role)) return
  }

  const { data: changed } = await admin.from('appointments').update({ status: parsed.data.status })
    .eq('id', appt.id).eq('organization_id', appt.organization_id).in('status', FROM[parsed.data.status]).select('id')
  if (changed?.length) scheduleSync(appt.id)

  revalidatePath('/portal/appointments')
}
