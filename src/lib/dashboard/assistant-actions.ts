'use server'

// Asistentes: SOLO administradores de VORTEX los crean y editan (regla del proyecto).
// El cliente únicamente los ve y los prueba en su portal.
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { requirePlatformAdmin } from './require-admin'
import { createAdminClient } from '@/lib/supabase/admin'
import type { ActionResult } from '@/lib/auth/actions'
import { PROVIDER_IDS } from '@/lib/ai/catalog'

const fail = (error: string): { success: false; error: string } => ({ success: false, error })
const field = (fd: FormData, key: string) => (fd.get(key) as string | null) ?? undefined

const AssistantSchema = z.object({
  name: z.string().trim().min(2, 'El nombre es muy corto').max(60, 'El nombre es muy largo'),
  description: z.string().trim().max(300, 'La descripción es muy larga').optional().transform((v) => v || null),
  provider: z.enum(PROVIDER_IDS, { errorMap: () => ({ message: 'Proveedor inválido' }) }),
  model: z.string().trim().min(1, 'Indica el modelo').max(100, 'Nombre de modelo muy largo'),
  system_instructions: z.string().trim().max(4000, 'Las instrucciones son muy largas (máx. 4000)').optional().transform((v) => v || null),
  temperature: z.coerce.number().min(0, 'Temperatura inválida').max(2, 'Temperatura inválida'),
  status: z.enum(['active', 'inactive', 'draft']).default('draft'),
})

function readForm(fd: FormData) {
  return {
    name: field(fd, 'name'),
    description: field(fd, 'description'),
    provider: field(fd, 'provider'),
    model: field(fd, 'model'),
    system_instructions: field(fd, 'system_instructions'),
    temperature: field(fd, 'temperature'),
    status: field(fd, 'status') || undefined,
  }
}

export async function adminCreateAssistantAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  if (!(await requirePlatformAdmin())) return fail('Solo los administradores de VORTEX pueden crear asistentes')

  const orgId = z.string().uuid().safeParse(field(formData, 'organization_id'))
  if (!orgId.success) return fail('Negocio inválido')
  const parsed = AssistantSchema.safeParse(readForm(formData))
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Datos inválidos')

  const admin = createAdminClient()
  const { data: org } = await admin.from('organizations').select('id').eq('id', orgId.data).maybeSingle()
  if (!org) return fail('Negocio no encontrado')

  const { data, error } = await admin
    .from('assistants')
    .insert({ organization_id: orgId.data, ...parsed.data })
    .select('id')
    .single()
  if (error || !data) {
    console.error('[assistants] admin insert:', error?.message)
    return fail('No se pudo crear el asistente')
  }

  revalidatePath(`/dashboard/clients/${orgId.data}`)
  redirect(`/dashboard/clients/${orgId.data}/assistants/${data.id}`)
}

export async function adminUpdateAssistantAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  if (!(await requirePlatformAdmin())) return fail('Solo los administradores de VORTEX pueden editar asistentes')

  const id = z.string().uuid().safeParse(field(formData, 'id'))
  const orgId = z.string().uuid().safeParse(field(formData, 'organization_id'))
  if (!id.success || !orgId.success) return fail('Asistente inválido')
  const parsed = AssistantSchema.safeParse(readForm(formData))
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Datos inválidos')

  // Se filtra por asistente Y negocio: un id de otro negocio no coincide.
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('assistants')
    .update(parsed.data)
    .eq('id', id.data)
    .eq('organization_id', orgId.data)
    .select('id')
  if (error) {
    console.error('[assistants] admin update:', error.message)
    return fail('No se pudo guardar')
  }
  if (!data || data.length === 0) return fail('Asistente no encontrado')

  revalidatePath(`/dashboard/clients/${orgId.data}`)
  revalidatePath(`/portal/assistant/${id.data}`)
  return { success: true }
}
