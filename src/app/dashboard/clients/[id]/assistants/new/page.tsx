import { notFound } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { AssistantForm } from '@/components/portal/assistant-form'
import { DEFAULT_PROVIDER_ID, getProviderMeta } from '@/lib/ai/catalog'
import { buildProviderOptions } from '@/lib/ai/options'
import { getDefaultProviderId } from '@/lib/ai/providers'

interface Props {
  params: Promise<{ id: string }>
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function AdminNewAssistantPage({ params }: Props) {
  const { id } = await params
  if (!UUID_RE.test(id)) notFound()

  const supabase = await createClient()
  const [{ data: org }, { count }, { data: sub }] = await Promise.all([
    supabase.from('organizations').select('id, name').eq('id', id).maybeSingle(),
    supabase.from('assistants').select('*', { count: 'exact', head: true }).eq('organization_id', id),
    supabase.from('subscriptions').select('plans(name, assistant_limit)').eq('organization_id', id).maybeSingle(),
  ])
  if (!org) notFound()

  const providers = buildProviderOptions()
  const defaultProvider = getProviderMeta(getDefaultProviderId()) ?? getProviderMeta(DEFAULT_PROVIDER_ID)!
  const limit = sub?.plans?.assistant_limit ?? 1
  const current = count ?? 0

  return (
    <div className="p-6 max-w-2xl">
      <Link href={`/dashboard/clients/${org.id}`} className="text-sm text-[hsl(var(--muted))] hover:text-[hsl(var(--foreground))] transition-colors">
        ← {org.name}
      </Link>
      <h1 className="text-2xl font-bold mt-2 mb-1">Nuevo asistente para {org.name}</h1>
      <p className="text-sm text-[hsl(var(--muted))] mb-4">
        Se crea como borrador. Cárgale conocimiento y pruébalo antes de activarlo.
      </p>
      <Link href={`/dashboard/clients/${org.id}/assistants/builder`} className="block mb-4 p-3 rounded-xl border border-[hsl(var(--brand))]/40 bg-[hsl(var(--brand))]/10 text-sm hover:bg-[hsl(var(--brand))]/15 transition-colors">
        <b>Recomendado: constructor guiado →</b>
        <span className="block text-xs text-[hsl(var(--muted))] mt-0.5">Plantillas por tipo de negocio con reglas listas para editar. Esta pantalla es el modo avanzado (todo a mano).</span>
      </Link>
      {current >= limit && (
        <div className="mb-4 p-3 rounded-lg bg-yellow-500/10 border border-yellow-500/20 text-xs text-yellow-300">
          Este negocio ya tiene {current} de {limit} asistente{limit !== 1 ? 's' : ''} de su plan
          {sub?.plans?.name ? ` (${sub.plans.name})` : ''}. Como administrador puedes crearlo igual; revisa si corresponde subir de plan.
        </div>
      )}
      <div className="bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl p-6">
        <AssistantForm
          mode="create"
          adminOrganizationId={org.id}
          providers={providers}
          initial={{
            name: '',
            description: '',
            provider: defaultProvider.id,
            model: defaultProvider.defaultModel,
            system_instructions: '',
            temperature: 0.4,
            status: 'draft',
          }}
        />
      </div>
    </div>
  )
}
