'use server'

// VORTEX marca como resuelta o ignorada una pregunta que el asistente no supo contestar. SOLO administradores.
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createAdminClient } from '@/lib/supabase/admin'
import { parsePrice } from '@/lib/knowledge/catalog-import'
import { requirePlatformAdmin } from './require-admin'

const Schema = z.object({
  id: z.string().uuid(),
  status: z.enum(['open', 'resolved', 'ignored']),
})

export async function setUnansweredStatusAction(formData: FormData): Promise<void> {
  const parsed = Schema.safeParse({ id: formData.get('id'), status: formData.get('status') })
  if (!parsed.success) return
  const adminId = await requirePlatformAdmin()
  if (!adminId) return

  const admin = createAdminClient()
  const { data: row } = await admin.from('unanswered_questions').select('organization_id').eq('id', parsed.data.id).maybeSingle()
  if (!row) return
  await admin
    .from('unanswered_questions')
    .update({
      status: parsed.data.status,
      resolved_by: parsed.data.status === 'open' ? null : adminId,
      resolved_at: parsed.data.status === 'open' ? null : new Date().toISOString(),
    })
    .eq('id', parsed.data.id)
  revalidatePath(`/dashboard/clients/${row.organization_id}/knowledge`)
}

const Answer = z.object({
  id: z.string().uuid(),
  kind: z.enum(['product', 'info']),
  title: z.string().trim().min(1).max(200),
  content: z.string().trim().max(4000),
  price: z.string().trim().max(20).optional(),
})

/**
 * Convierte una pregunta sin respuesta en conocimiento con un solo envío:
 *  - "product": un producto/servicio nuevo en el catálogo (con precio opcional; la IA lo mejora después).
 *  - "info": una entrada de información general (horarios, políticas, preguntas frecuentes).
 * Solo si se guardó bien, la pregunta se marca como resuelta.
 */
export async function answerUnansweredAction(formData: FormData): Promise<void> {
  const parsed = Answer.safeParse({
    id: formData.get('id'),
    kind: formData.get('kind'),
    title: formData.get('title'),
    content: formData.get('content') ?? '',
    price: (formData.get('price') as string | null) ?? undefined,
  })
  if (!parsed.success) return
  const { id, kind, title, content, price } = parsed.data
  if (kind === 'info' && !content) return // una entrada de información sin texto no sirve
  const adminId = await requirePlatformAdmin()
  if (!adminId) return

  const admin = createAdminClient()
  const { data: row } = await admin.from('unanswered_questions').select('organization_id, status').eq('id', id).maybeSingle()
  if (!row || row.status !== 'open') return

  let saved = false
  if (kind === 'product') {
    const parsedPrice = price ? parsePrice(price) : null
    if (parsedPrice === undefined) return // precio escrito pero inválido: no se guarda a medias
    const { error } = await admin.from('catalog_items').insert({
      organization_id: row.organization_id, name: title, description: content || null, price: parsedPrice,
    })
    if (error) console.error('[sin-respuesta] producto:', error.message)
    saved = !error
  } else {
    const { error } = await admin.from('knowledge_entries').insert({
      organization_id: row.organization_id, title, content, status: 'active',
    })
    if (error) console.error('[sin-respuesta] información:', error.message)
    saved = !error
  }
  if (!saved) return

  await admin.from('unanswered_questions')
    .update({ status: 'resolved', resolved_by: adminId, resolved_at: new Date().toISOString() })
    .eq('id', id)
  revalidatePath(`/dashboard/clients/${row.organization_id}/knowledge`)
  revalidatePath('/dashboard/review')
}
