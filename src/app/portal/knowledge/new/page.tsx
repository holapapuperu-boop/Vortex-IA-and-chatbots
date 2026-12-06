import { createClient } from '@/lib/supabase/server'
import { KnowledgeForm } from '@/components/portal/knowledge-form'

export default async function NewKnowledgePage() {
  const supabase = await createClient()
  const { data: assistants } = await supabase.from('assistants').select('id, name').order('name')

  return (
    <div className="p-6 max-w-2xl">
      <a href="/portal/knowledge" className="text-sm text-[hsl(var(--muted))] hover:text-[hsl(var(--foreground))] transition-colors">
        ← Base de conocimiento
      </a>
      <h1 className="text-2xl font-bold mt-2 mb-1">Nueva entrada</h1>
      <p className="text-sm text-[hsl(var(--muted))] mb-6">
        Tu asistente solo responde con datos del negocio que estén aquí: horarios, precios, servicios, políticas…
      </p>

      <div className="bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl p-6">
        <KnowledgeForm assistants={assistants ?? []} />
      </div>
    </div>
  )
}
