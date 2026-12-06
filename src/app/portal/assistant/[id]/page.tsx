import Link from 'next/link'
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { TestChat } from '@/components/portal/test-chat'
import { buildProviderOptions } from '@/lib/ai/options'

interface Props {
  params: Promise<{ id: string }>
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function AssistantDetailPage({ params }: Props) {
  const { id } = await params
  if (!UUID_RE.test(id)) notFound()

  const supabase = await createClient()
  const { data: assistant } = await supabase.from('assistants').select('*').eq('id', id).maybeSingle()
  if (!assistant) notFound() // RLS: solo existen los de mi organización

  const providers = buildProviderOptions()
  const provider = providers.find((p) => p.id === assistant.provider)

  const { count: knowledgeCount } = await supabase
    .from('knowledge_entries')
    .select('*', { count: 'exact', head: true })
    .eq('organization_id', assistant.organization_id)
    .eq('status', 'active')
    .or(`assistant_id.is.null,assistant_id.eq.${assistant.id}`)

  return (
    <div className="p-6 space-y-6">
      <div>
        <Link href="/portal/assistant" className="text-sm text-[hsl(var(--muted))] hover:text-[hsl(var(--foreground))] transition-colors">
          ← Mis asistentes
        </Link>
        <h1 className="text-2xl font-bold mt-2">{assistant.name}</h1>
        <p className="text-sm text-[hsl(var(--muted))] mt-1">
          {knowledgeCount ?? 0} entradas de conocimiento disponibles ·{' '}
          <a href="/portal/knowledge" className="text-[hsl(var(--brand))] hover:opacity-80">administrar</a>
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
        <div className="bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl p-6 space-y-4 text-sm">
          <div>
            <p className="text-xs text-[hsl(var(--muted))]">Descripción</p>
            <p>{assistant.description || 'Sin descripción'}</p>
          </div>
          <div>
            <p className="text-xs text-[hsl(var(--muted))]">Estado</p>
            <p>{assistant.status === 'active' ? 'Activo' : assistant.status === 'draft' ? 'Borrador' : 'Inactivo'}</p>
          </div>
          <p className="text-xs text-[hsl(var(--muted))] border-t border-[hsl(var(--border))] pt-4">
            Este asistente lo configura el equipo de VORTEX. Puedes probarlo aquí y mantener actualizada su información
            en Conocimiento. Para cambiar su forma de responder, contáctanos.
          </p>
        </div>

        <div className="space-y-3">
          {provider && !provider.configured && (
            <div className="p-3 rounded-lg bg-yellow-500/10 border border-yellow-500/20 text-xs text-yellow-300">
              {provider.label} aún no está configurado en el servidor, así que las pruebas fallarán hasta que el
              administrador agregue <code className="font-mono">{provider.envKey}</code>.
            </div>
          )}
          <TestChat assistantId={assistant.id} assistantName={assistant.name} />
        </div>
      </div>
    </div>
  )
}
