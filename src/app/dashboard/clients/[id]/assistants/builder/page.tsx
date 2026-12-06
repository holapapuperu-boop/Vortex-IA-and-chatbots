import Link from 'next/link'
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { TIERS } from '@/lib/assistant-config/entitlements'
import { suggestTemplate } from '@/lib/builder/library'
import { parseBuilderConfig } from '@/lib/builder/config'
import { resolveTier } from '@/lib/builder/plan'
import { BuilderWizard } from '@/components/dashboard/builder-wizard'

export const dynamic = 'force-dynamic'
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function BuilderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ assistant?: string }> }) {
  const { id } = await params
  const { assistant: assistantParam } = await searchParams
  if (!UUID_RE.test(id)) notFound()
  const supabase = await createClient()
  const [{ data: org }, { count }, withTier] = await Promise.all([
    supabase.from('organizations').select('id, name, business_type').eq('id', id).maybeSingle(),
    supabase.from('assistants').select('*', { count: 'exact', head: true }).eq('organization_id', id),
    supabase.from('subscriptions').select('plans(name, tier)').eq('organization_id', id).maybeSingle(),
  ])
  if (!org) notFound()
  // Si la columna plans.tier todavía no existe (migración 007), se deduce del nombre del plan
  const plan = withTier.error
    ? ((await supabase.from('subscriptions').select('plans(name)').eq('organization_id', id).maybeSingle()).data?.plans as { name: string } | null)
    : (withTier.data?.plans as { name: string; tier: string | null } | null)
  const tier = resolveTier(plan)
  const suggested = suggestTemplate(org.business_type)

  // Reabrir un asistente creado con el constructor
  let editing: { assistantId: string; status: string; assistantName: string; welcome: string; quick: string[]; config: NonNullable<ReturnType<typeof parseBuilderConfig>> } | null = null
  if (assistantParam && UUID_RE.test(assistantParam)) {
    const { data: a } = await supabase.from('assistants').select('id, name, status, welcome_message, quick_replies, builder_config').eq('id', assistantParam).eq('organization_id', id).maybeSingle()
    const config = a ? parseBuilderConfig(a.builder_config) : null
    if (!a || !config) notFound()
    editing = { assistantId: a.id, status: a.status, assistantName: a.name, welcome: a.welcome_message ?? '', quick: a.quick_replies ?? [], config }
  }

  return (
    <div className="p-6 max-w-3xl">
      <Link href={`/dashboard/clients/${org.id}`} className="text-sm text-[hsl(var(--muted))] hover:text-[hsl(var(--foreground))] transition-colors">← {org.name}</Link>
      <h1 className="text-2xl font-bold mt-2 mb-1">{editing ? `Editar: ${editing.assistantName}` : 'Constructor de asistentes'}</h1>
      <p className="text-sm text-[hsl(var(--muted))] mb-5">Elige una plantilla, ajusta las reglas y crea el asistente de {org.name} en minutos. ¿Prefieres hacerlo a mano? <Link href={`/dashboard/clients/${org.id}/assistants/new`} className="text-[hsl(var(--brand))] hover:underline">Modo avanzado</Link>.</p>
      <BuilderWizard
        organizationId={org.id}
        organizationName={org.name}
        suggestedTemplateId={suggested?.id ?? null}
        tier={tier}
        tierLabel={TIERS[tier].label}
        existingAssistants={count ?? 0}
        maxAssistants={TIERS[tier].maxAssistants}
        editing={editing}
      />
    </div>
  )
}
