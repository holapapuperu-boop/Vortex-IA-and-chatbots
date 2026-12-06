import { notFound } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { AssistantForm } from '@/components/portal/assistant-form'
import { buildProviderOptions } from '@/lib/ai/options'

interface Props {
  params: Promise<{ id: string; assistantId: string }>
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function AdminAssistantPage({ params }: Props) {
  const { id, assistantId } = await params
  if (!UUID_RE.test(id) || !UUID_RE.test(assistantId)) notFound()

  const supabase = await createClient()
  const [{ data: org }, { data: assistant }] = await Promise.all([
    supabase.from('organizations').select('id, name, slug').eq('id', id).maybeSingle(),
    supabase.from('assistants').select('*').eq('id', assistantId).eq('organization_id', id).maybeSingle(),
  ])
  if (!org || !assistant) notFound()

  return (
    <div className="p-6 max-w-2xl">
      <Link href={`/dashboard/clients/${org.id}`} className="text-sm text-[hsl(var(--muted))] hover:text-[hsl(var(--foreground))] transition-colors">
        ← {org.name}
      </Link>
      <h1 className="text-2xl font-bold mt-2 mb-1">{assistant.name}</h1>
      <p className="text-sm text-[hsl(var(--muted))] mb-6">
        Solo VORTEX edita esta configuración. El cliente puede verla y probarla desde su portal.
      </p>
      <div className="bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl p-6">
        <AssistantForm
          mode="edit"
          adminOrganizationId={org.id}
          providers={buildProviderOptions()}
          initial={{
            id: assistant.id,
            name: assistant.name,
            description: assistant.description ?? '',
            provider: assistant.provider,
            model: assistant.model,
            system_instructions: assistant.system_instructions ?? '',
            temperature: assistant.temperature,
            status: assistant.status,
          }}
        />
      </div>
    </div>
  )
}
