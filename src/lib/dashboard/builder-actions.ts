'use server'

// Constructor guiado: crea un asistente (siempre como BORRADOR) a partir de una plantilla editada por un administrador de VORTEX.
// Nada se publica solo: el administrador lo prueba y lo activa después (regla del proyecto).
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase/admin'
import type { ActionResult } from '@/lib/auth/actions'
import { DEFAULT_PROVIDER_ID, getProviderMeta } from '@/lib/ai/catalog'
import { getDefaultProviderId } from '@/lib/ai/providers'
import { buildAssistantFromPayload } from '@/lib/builder/payload'
import { resolveTier } from '@/lib/builder/plan'
import { requirePlatformAdmin } from './require-admin'

const fail = (error: string): ActionResult => ({ success: false, error })

export async function createFromTemplateAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  if (!(await requirePlatformAdmin())) return fail('Solo los administradores de VORTEX pueden crear asistentes')

  let raw: unknown
  try {
    raw = JSON.parse(String(formData.get('payload') ?? ''))
  } catch {
    return fail('Datos inválidos')
  }
  const orgId = typeof raw === 'object' && raw !== null ? (raw as { organizationId?: unknown }).organizationId : null
  if (typeof orgId !== 'string') return fail('Negocio inválido')

  const admin = createAdminClient()
  const { data: org } = await admin.from('organizations').select('id, name').eq('id', orgId).maybeSingle()
  if (!org) return fail('Negocio no encontrado')

  // Plan del negocio: si la columna plans.tier (migración 007) no existe todavía, se deduce del nombre del plan
  let plan: { tier?: string | null; name?: string | null } | null = null
  const withTier = await admin.from('subscriptions').select('plans(name, tier)').eq('organization_id', org.id).maybeSingle()
  if (!withTier.error) plan = (withTier.data?.plans as { name: string; tier: string | null } | null) ?? null
  else {
    const noTier = await admin.from('subscriptions').select('plans(name)').eq('organization_id', org.id).maybeSingle()
    plan = (noTier.data?.plans as { name: string } | null) ?? null
  }

  const { count } = await admin.from('assistants').select('*', { count: 'exact', head: true }).eq('organization_id', org.id)
  const meta = getProviderMeta(getDefaultProviderId()) ?? getProviderMeta(DEFAULT_PROVIDER_ID)!

  const built = buildAssistantFromPayload(raw, {
    businessName: org.name,
    tier: resolveTier(plan),
    existingAssistants: count ?? 0,
    provider: meta.id,
    model: meta.defaultModel,
  })
  if (!built.ok) return fail(built.error)

  // Edición de un asistente ya creado con el constructor: se actualizan SOLO sus textos y su configuración
  // (el estado, el proveedor y el modelo no cambian; si está activo, los cambios aplican de inmediato).
  if (built.assistantId) {
    const { data: current } = await admin.from('assistants').select('id, builder_config').eq('id', built.assistantId).eq('organization_id', org.id).maybeSingle()
    if (!current || current.builder_config === null) return fail('Ese asistente no se creó con el constructor o no pertenece al negocio')
    const { row } = built
    const upd = await admin
      .from('assistants')
      .update({ name: row.name, description: row.description, system_instructions: row.system_instructions, welcome_message: row.welcome_message, quick_replies: row.quick_replies, builder_config: built.builderConfig as never })
      .eq('id', built.assistantId)
      .eq('organization_id', org.id)
    if (upd.error) {
      console.error('[builder] update:', upd.error.message)
      return fail('No se pudo guardar el asistente')
    }
    revalidatePath(`/dashboard/clients/${org.id}`)
    redirect(`/dashboard/clients/${org.id}/assistants/${built.assistantId}`)
  }

  let ins = await admin
    .from('assistants')
    .insert({ organization_id: org.id, ...built.row, builder_config: built.builderConfig as never })
    .select('id')
    .single()
  // Migración 018 sin aplicar: se crea igual (el asistente funciona; solo no se podrá reabrir en el constructor)
  if (ins.error?.code === '42703' || ins.error?.message?.includes('builder_config')) {
    ins = await admin.from('assistants').insert({ organization_id: org.id, ...built.row }).select('id').single()
  }
  if (ins.error || !ins.data) {
    console.error('[builder] insert:', ins.error?.message)
    return fail('No se pudo crear el asistente')
  }

  revalidatePath(`/dashboard/clients/${org.id}`)
  redirect(`/dashboard/clients/${org.id}/assistants/${ins.data.id}`)
}
