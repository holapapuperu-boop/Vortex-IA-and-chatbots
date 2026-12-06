'use server'

import { retrieveContext } from '@/lib/knowledge/retrieve'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import type { ActionResult } from '@/lib/auth/actions'
import { PROVIDER_IDS } from '@/lib/ai/catalog'
import { describeAIError, generateAssistantReply } from '@/lib/ai/engine'
import { QUOTA_MESSAGES, finalizeUsage, releaseQuotaReservation, reserveMessageQuota } from '@/lib/ai/quota'
import type { ChatMessage } from '@/lib/ai/types'

// ============================================================
// Contexto del usuario (organización + rol)
// ============================================================

async function getOrgContext() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null

  const { data: member } = await supabase
    .from('organization_members')
    .select('organization_id, role')
    .eq('user_id', user.id)
    .eq('status', 'active')
    .limit(1)
    .maybeSingle()

  if (!member) return null
  return { supabase, userId: user.id, orgId: member.organization_id, role: member.role }
}

const canEdit = (role: string) => role === 'owner' || role === 'manager'
const fail = (error: string): { success: false; error: string } => ({ success: false, error })
const firstIssue = (err: z.ZodError) => err.issues[0]?.message ?? 'Datos inválidos'
const field = (fd: FormData, key: string) => (fd.get(key) as string | null) ?? undefined

// ============================================================
// ASISTENTES
// ============================================================

// Los asistentes los crean y editan SOLO los administradores de VORTEX
// (src/lib/dashboard/assistant-actions.ts). El cliente los ve y los prueba desde su portal.
const ADMIN_ONLY = 'Los asistentes los administra el equipo de VORTEX. Contáctanos para pedir un cambio.'

export async function createAssistantAction(_prev: ActionResult, _formData: FormData): Promise<ActionResult> {
  return fail(ADMIN_ONLY)
}

export async function updateAssistantAction(_prev: ActionResult, _formData: FormData): Promise<ActionResult> {
  return fail(ADMIN_ONLY)
}

// ============================================================
// BASE DE CONOCIMIENTO
// ============================================================

const KnowledgeSchema = z.object({
  title: z.string().trim().min(2, 'El título es muy corto').max(120, 'El título es muy largo'),
  content: z.string().trim().min(5, 'El contenido es muy corto').max(8000, 'El contenido es muy largo (máx. 8000)'),
  category: z.string().trim().max(50, 'Categoría muy larga').optional().transform((v) => v || null),
  assistant_id: z.string().optional().transform((v) => v || null),
})

export async function createKnowledgeAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await getOrgContext()
  if (!ctx) return fail('No autenticado')
  if (!canEdit(ctx.role)) return fail('No tienes permiso para agregar conocimiento')

  const parsed = KnowledgeSchema.safeParse({
    title: field(formData, 'title'),
    content: field(formData, 'content'),
    category: field(formData, 'category'),
    assistant_id: field(formData, 'assistant_id'),
  })
  if (!parsed.success) return fail(firstIssue(parsed.error))

  if (parsed.data.assistant_id) {
    const uuid = z.string().uuid().safeParse(parsed.data.assistant_id)
    if (!uuid.success) return fail('Asistente inválido')
    const { data: owned } = await ctx.supabase
      .from('assistants')
      .select('id')
      .eq('id', uuid.data)
      .eq('organization_id', ctx.orgId)
      .maybeSingle()
    if (!owned) return fail('Asistente no encontrado')
  }

  const { error } = await ctx.supabase
    .from('knowledge_entries')
    .insert({ organization_id: ctx.orgId, ...parsed.data })

  if (error) {
    console.error('[knowledge] insert:', error.message)
    return fail('No se pudo guardar la entrada')
  }

  revalidatePath('/portal/knowledge')
  redirect('/portal/knowledge')
}

export async function deleteKnowledgeAction(id: string): Promise<void> {
  const ctx = await getOrgContext()
  if (!ctx || !canEdit(ctx.role)) return
  const uuid = z.string().uuid().safeParse(id)
  if (!uuid.success) return

  await ctx.supabase
    .from('knowledge_entries')
    .delete()
    .eq('id', uuid.data)
    .eq('organization_id', ctx.orgId)

  revalidatePath('/portal/knowledge')
}

// ============================================================
// CHAT DE PRUEBA
// ============================================================

const HistorySchema = z
  .array(
    z.object({
      role: z.enum(['user', 'assistant']),
      content: z.string().max(2000, 'El mensaje es muy largo (máx. 2000 caracteres)'),
    })
  )
  .min(1)
  .max(20, 'La conversación de prueba es muy larga; reiníciala')

export async function sendTestMessageAction(
  assistantId: string,
  history: ChatMessage[]
): Promise<ActionResult<{ reply: string }>> {
  const ctx = await getOrgContext()
  if (!ctx) return fail('No autenticado')

  const id = z.string().uuid().safeParse(assistantId)
  if (!id.success) return fail('Asistente inválido')

  const parsedHistory = HistorySchema.safeParse(history)
  if (!parsedHistory.success) return fail(firstIssue(parsedHistory.error))

  const [{ data: assistant }, { data: org }] = await Promise.all([
    ctx.supabase.from('assistants').select('*').eq('id', id.data).eq('organization_id', ctx.orgId).maybeSingle(),
    ctx.supabase.from('organizations').select('*').eq('id', ctx.orgId).maybeSingle(),
  ])
  if (!assistant || !org) return fail('Asistente no encontrado')

  const quota = await reserveMessageQuota({
    organizationId: ctx.orgId,
    assistantId: assistant.id,
    provider: assistant.provider,
    model: assistant.model,
    usageType: 'test',
  })
  if (!quota.allowed && quota.reason) return fail(QUOTA_MESSAGES[quota.reason])

  // id.data ya está validado como UUID, es seguro dentro del filtro or()
  const { data: knowledge } = await ctx.supabase
    .from('knowledge_entries')
    .select('title, content, category')
    .eq('organization_id', ctx.orgId)
    .eq('status', 'active')
    .or(`assistant_id.is.null,assistant_id.eq.${id.data}`)
    .order('created_at', { ascending: true })

  // Misma búsqueda que el chat real, para que la prueba se comporte igual (si falla, se prueba sin ella)
  const lastUser = parsedHistory.data.filter((m) => m.role === 'user').slice(-2).map((m) => m.content).join(' ')
  const retrieved = await retrieveContext(ctx.orgId, assistant.id, lastUser).catch(() => null)

  try {
    const result = await generateAssistantReply({
      organization: org,
      assistant,
      knowledge: knowledge ?? [],
      retrieved: retrieved ?? undefined,
      history: parsedHistory.data,
    })

    if (quota.usageId) {
      await finalizeUsage(quota.usageId, result.inputTokens, result.outputTokens)
    }

    return { success: true, data: { reply: result.text } }
  } catch (err) {
    if (quota.usageId) {
      await releaseQuotaReservation(quota.usageId)
    }
    console.error('[ai] test message failed:', err)
    return fail(describeAIError(err, 'client'))
  }
}
