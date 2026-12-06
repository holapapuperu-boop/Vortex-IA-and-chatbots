'use server'

// Ajustes de los avisos al negocio y aviso de prueba. SOLO administradores de VORTEX (se verifica en el servidor).
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createAdminClient } from '@/lib/supabase/admin'
import type { ActionResult } from '@/lib/auth/actions'
import { isValidEmail } from '@/lib/notify/recipients'
import { sendTestNotice } from '@/lib/notify/service'
import { requirePlatformAdmin } from './require-admin'

const uuid = z.string().uuid()

/** Guarda el correo de avisos del negocio y si los avisos están activados. */
export async function saveNotifySettingsAction(formData: FormData): Promise<void> {
  const id = uuid.safeParse(formData.get('organization_id'))
  if (!id.success) return
  if (!(await requirePlatformAdmin())) return
  const raw = String(formData.get('contact_email') ?? '').trim().toLowerCase()
  if (raw && !isValidEmail(raw)) return // correo mal escrito: no se guarda a medias
  await createAdminClient()
    .from('organizations')
    .update({ contact_email: raw || null, notify_leads: formData.get('notify_leads') === 'on' })
    .eq('id', id.data)
  revalidatePath(`/dashboard/clients/${id.data}`)
}

/** Manda un correo de prueba a los destinatarios del negocio para comprobar que llega. */
export async function sendTestNoticeAction(_prev: ActionResult<{ to: number }>, formData: FormData): Promise<ActionResult<{ to: number }>> {
  if (!(await requirePlatformAdmin())) return { success: false, error: 'Solo los administradores de VORTEX pueden hacer esto' }
  const id = uuid.safeParse(formData.get('organization_id'))
  if (!id.success) return { success: false, error: 'Negocio inválido' }
  const r = await sendTestNotice(id.data)
  revalidatePath('/dashboard/leads')
  return r.ok ? { success: true, data: { to: r.to } } : { success: false, error: r.error ?? 'No se pudo enviar' }
}
