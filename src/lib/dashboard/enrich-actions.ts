'use server'

// Mejora del catálogo con IA y revisión humana. SOLO administradores de VORTEX (se verifica en el servidor).
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createAdminClient } from '@/lib/supabase/admin'
import type { ActionResult } from '@/lib/auth/actions'
import { enrichOrganizationCatalog, type EnrichRun } from '@/lib/knowledge/enrich-service'
import { requirePlatformAdmin } from './require-admin'

// La duración máxima (maxDuration) se define en las páginas que usan estas acciones.
const uuid = z.string().uuid()

function refresh(orgId: string) {
  revalidatePath(`/dashboard/clients/${orgId}/knowledge`)
  revalidatePath('/dashboard/review')
}

/** Botón "Mejorar con IA": revisa por tandas lo que falta y deja las descripciones nuevas pendientes de aprobar. */
export async function enrichCatalogAction(_prev: ActionResult<EnrichRun>, formData: FormData): Promise<ActionResult<EnrichRun>> {
  if (!(await requirePlatformAdmin())) return { success: false, error: 'Solo los administradores de VORTEX pueden hacer esto' }
  const orgId = uuid.safeParse(formData.get('organization_id'))
  if (!orgId.success) return { success: false, error: 'Negocio inválido' }
  const { data: org } = await createAdminClient().from('organizations').select('id').eq('id', orgId.data).maybeSingle()
  if (!org) return { success: false, error: 'Negocio no encontrado' }

  const run = await enrichOrganizationCatalog(orgId.data)
  refresh(orgId.data)
  return { success: true, data: run }
}

const Decision = z.object({ id: uuid, organization_id: uuid, decision: z.enum(['approve', 'reject']) })

/** Aprobar publica la descripción sugerida (el asistente ya la puede usar); rechazar la descarta. */
export async function reviewSuggestionAction(formData: FormData): Promise<void> {
  const parsed = Decision.safeParse({
    id: formData.get('id'),
    organization_id: formData.get('organization_id'),
    decision: formData.get('decision'),
  })
  if (!parsed.success) return
  if (!(await requirePlatformAdmin())) return
  const admin = createAdminClient()
  const { id, organization_id, decision } = parsed.data

  // Solo si sigue pendiente y es de ese negocio (nadie aprueba algo ya cambiado ni de otro negocio)
  const { data: item } = await admin
    .from('catalog_items')
    .select('id, suggested_description')
    .eq('id', id).eq('organization_id', organization_id).eq('review_status', 'pending')
    .maybeSingle()
  if (!item) return

  if (decision === 'approve' && item.suggested_description) {
    await admin.from('catalog_items')
      .update({ description: item.suggested_description, suggested_description: null, review_status: 'approved' })
      .eq('id', id).eq('organization_id', organization_id)
  } else {
    await admin.from('catalog_items')
      .update({ suggested_description: null, review_status: 'rejected' })
      .eq('id', id).eq('organization_id', organization_id)
  }
  refresh(organization_id)
}

/** "Aprobar todas" de un negocio. */
export async function approveAllSuggestionsAction(formData: FormData): Promise<void> {
  const orgId = uuid.safeParse(formData.get('organization_id'))
  if (!orgId.success) return
  if (!(await requirePlatformAdmin())) return
  const admin = createAdminClient()
  const { data: pending } = await admin
    .from('catalog_items')
    .select('id, suggested_description')
    .eq('organization_id', orgId.data).eq('review_status', 'pending').eq('status', 'active')
    .not('suggested_description', 'is', null)
    .limit(500)
  for (const p of pending ?? []) {
    await admin.from('catalog_items')
      .update({ description: p.suggested_description, suggested_description: null, review_status: 'approved' })
      .eq('id', p.id).eq('organization_id', orgId.data)
  }
  refresh(orgId.data)
}

const Edit = z.object({
  id: uuid,
  organization_id: uuid,
  name: z.string().trim().min(1, 'Escribe un nombre').max(200),
  description: z.string().trim().max(4000).optional().transform((v) => v || null),
  category: z.string().trim().max(100).optional().transform((v) => v || null),
})

/** Completar a mano un producto (lo que la IA no puede adivinar). Vuelve a la cola de mejora con los datos nuevos. */
export async function updateCatalogItemAction(formData: FormData): Promise<void> {
  const parsed = Edit.safeParse({
    id: formData.get('id'),
    organization_id: formData.get('organization_id'),
    name: formData.get('name'),
    description: formData.get('description') ?? undefined,
    category: formData.get('category') ?? undefined,
  })
  if (!parsed.success) return
  if (!(await requirePlatformAdmin())) return
  const { id, organization_id, ...fields } = parsed.data
  await createAdminClient().from('catalog_items')
    .update({ ...fields, enriched_at: null, review_status: 'none', suggested_description: null })
    .eq('id', id).eq('organization_id', organization_id)
  refresh(organization_id)
}
