'use server'

import { createAdminClient } from '@/lib/supabase/admin'
import { requireAdmin } from '@/lib/auth/guards'
import { createInvitationAction, type ActionResult } from '@/lib/auth/actions'
import { z } from 'zod'
import { revalidatePath } from 'next/cache'

export type CreateClientResult = ActionResult<{ inviteUrl: string; orgId: string }>

// ============================================================
// CREAR CLIENTE (organización + invitación)
// ============================================================

const NewClientSchema = z.object({
  name: z.string().min(2, 'Nombre muy corto'),
  owner_email: z.string().email('Email inválido'),
  plan_id: z.string().uuid('Selecciona un plan'),
  description: z.string().optional(),
})

export async function createClientAction(
  _prev: CreateClientResult,
  formData: FormData
): Promise<CreateClientResult> {
  const auth = await requireAdmin()
  if (!auth) return { success: false, error: 'Sin permisos' }

  const raw = {
    name: formData.get('name') as string,
    owner_email: formData.get('owner_email') as string,
    plan_id: formData.get('plan_id') as string,
    description: formData.get('description') as string || undefined,
  }

  const parsed = NewClientSchema.safeParse(raw)
  if (!parsed.success) {
    const first = Object.values(parsed.error.flatten().fieldErrors)[0]?.[0]
    return { success: false, error: first ?? 'Datos inválidos' }
  }

  // Generar slug único
  const baseSlug = parsed.data.name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

  const admin = createAdminClient()

  // Verificar unicidad del slug
  let slug = baseSlug
  let attempts = 0
  while (attempts < 5) {
    const { data: existing } = await admin.from('organizations').select('id').eq('slug', slug).single()
    if (!existing) break
    slug = `${baseSlug}-${Math.floor(Math.random() * 1000)}`
    attempts++
  }

  // Crear la organización
  const { data: org, error: orgError } = await admin.from('organizations').insert({
    name: parsed.data.name,
    slug,
    description: parsed.data.description ?? null,
    status: 'active',
  }).select('id').single()

  if (orgError || !org) {
    return { success: false, error: 'Error al crear la organización' }
  }

  // Crear suscripción en trial
  const trialEnd = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString()
  const { error: subError } = await admin.from('subscriptions').insert({
    organization_id: org.id,
    plan_id: parsed.data.plan_id,
    status: 'trialing',
    current_period_start: new Date().toISOString(),
    current_period_end: trialEnd,
  })

  if (subError) {
    await admin.from('organizations').delete().eq('id', org.id)
    return { success: false, error: 'Error al asignar el plan de suscripción' }
  }

  // Crear invitación
  const inviteResult = await createInvitationAction(org.id, parsed.data.owner_email, 'owner')
  if (!inviteResult.success) {
    // La org ya fue creada — devolver éxito parcial con advertencia
    return {
      success: false,
      error: `Organización creada pero error al generar invitación: ${inviteResult.error}`,
    }
  }

  revalidatePath('/dashboard/clients')
  return {
    success: true,
    data: { inviteUrl: inviteResult.data!.inviteUrl, orgId: org.id },
  }
}

// ============================================================
// ACTUALIZAR ESTADO DE ORGANIZACIÓN
// ============================================================

export async function updateOrgStatusAction(
  orgId: string,
  status: string
): Promise<ActionResult> {
  const validStatuses = ['active', 'suspended', 'cancelled']
  if (!validStatuses.includes(status)) return { success: false, error: 'Estado inválido' }

  const idCheck = z.string().uuid().safeParse(orgId)
  if (!idCheck.success) return { success: false, error: 'Organización inválida' }

  const auth = await requireAdmin()
  if (!auth) return { success: false, error: 'Sin permisos' }

  const admin = createAdminClient()
  const { error } = await admin
    .from('organizations')
    .update({ status })
    .eq('id', idCheck.data)

  if (error) return { success: false, error: 'Error al actualizar estado' }

  revalidatePath('/dashboard/clients')
  revalidatePath(`/dashboard/clients/${orgId}`)
  return { success: true }
}
