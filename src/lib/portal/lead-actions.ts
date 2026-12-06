'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

const Schema = z.object({
  lead_id: z.string().uuid(),
  status: z.enum(['new', 'contacted', 'closed']),
})

/**
 * El negocio marca el seguimiento de una solicitud (nueva / contactada / cerrada).
 * Se escribe con la clave de servidor DESPUÉS de comprobar en el servidor que la solicitud es de su negocio
 * y que el usuario es miembro activo con rol de gestión; el cliente no escribe directo en la base.
 */
export async function setLeadStatusAction(formData: FormData): Promise<void> {
  const parsed = Schema.safeParse({ lead_id: formData.get('lead_id'), status: formData.get('status') })
  if (!parsed.success) return

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return

  const admin = createAdminClient()
  const { data: lead } = await admin.from('leads').select('id, organization_id').eq('id', parsed.data.lead_id).maybeSingle()
  if (!lead) return

  const { data: profile } = await supabase.from('profiles').select('platform_role').eq('id', user.id).single()
  if (profile?.platform_role !== 'admin') {
    const { data: member } = await supabase
      .from('organization_members')
      .select('role')
      .eq('user_id', user.id)
      .eq('organization_id', lead.organization_id)
      .eq('status', 'active')
      .maybeSingle()
    if (!member || !['owner', 'manager', 'staff'].includes(member.role)) return
  }

  await admin
    .from('leads')
    .update({
      status: parsed.data.status,
      contacted_by: parsed.data.status === 'new' ? null : user.id,
      contacted_at: parsed.data.status === 'new' ? null : new Date().toISOString(),
    })
    .eq('id', lead.id)
    .eq('organization_id', lead.organization_id)

  revalidatePath('/portal/leads')
}
