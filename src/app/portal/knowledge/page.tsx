import { createClient } from '@/lib/supabase/server'
import { BookOpen, Plus } from 'lucide-react'
import Link from 'next/link'
import { deleteKnowledgeAction } from '@/lib/portal/actions'

export default async function KnowledgePage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null

  const { data: membership } = await supabase
    .from('organization_members')
    .select('organization_id')
    .eq('user_id', user.id)
    .eq('status', 'active')
    .single()

  const orgId = membership?.organization_id

  const { data: entries } = await supabase
    .from('knowledge_entries')
    .select('id, title, category, content, created_at')
    .eq('organization_id', orgId ?? '')
    .order('created_at', { ascending: false })

  const categories = [...new Set((entries ?? []).map((e) => e.category).filter((c): c is string => Boolean(c)))]

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-white">Base de conocimiento</h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
            <span className="font-mono tabular-nums">{entries?.length ?? 0}</span> entradas · Tu asistente IA aprende de aquí
          </p>
        </div>
        <Link
          href="/portal/knowledge/new"
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[#E11D48] hover:bg-[#BE123C] text-white text-sm font-medium transition-colors"
        >
          <Plus className="w-4 h-4" />
          Agregar
        </Link>
      </div>

      {!entries || entries.length === 0 ? (
        <div className="bg-white dark:bg-[#111113] border border-black/[0.07] dark:border-white/[0.08] rounded-xl p-12 text-center">
          <BookOpen className="w-10 h-10 mx-auto mb-3 opacity-30 text-zinc-400" />
          <p className="font-medium mb-1 text-zinc-900 dark:text-white">Sin entradas de conocimiento</p>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mb-4">
            Agrega información sobre tu negocio: horarios, precios, servicios, FAQs...
          </p>
          <Link
            href="/portal/knowledge/new"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#E11D48] hover:bg-[#BE123C] text-white text-sm font-medium transition-colors"
          >
            <Plus className="w-4 h-4" />
            Primera entrada
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Filtro por categoría */}
          {categories.length > 0 && (
            <div className="flex gap-2 flex-wrap">
              <span className="px-3 py-1 rounded-full bg-rose-500/10 text-rose-400 border border-rose-500/20 text-xs font-medium">
                Todos (<span className="font-mono tabular-nums">{entries.length}</span>)
              </span>
              {categories.map(cat => (
                <span key={cat} className="px-3 py-1 rounded-full bg-white dark:bg-[#111113] border border-black/[0.07] dark:border-white/[0.08] text-xs text-zinc-500 dark:text-zinc-400">
                  {cat}
                </span>
              ))}
            </div>
          )}

          <div className="bg-white dark:bg-[#111113] border border-black/[0.07] dark:border-white/[0.08] rounded-xl divide-y divide-black/[0.06] dark:divide-white/[0.06]">
            {entries.map((entry) => (
              <div key={entry.id} className="p-4 hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <p className="text-sm font-medium">{entry.title}</p>
                      {entry.category && (
                        <span className="text-xs px-2 py-0.5 rounded-full bg-[hsl(var(--surface-raised))] text-[hsl(var(--muted))]">
                          {entry.category}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[hsl(var(--muted))] line-clamp-2">{entry.content}</p>
                  </div>
                  <div className="flex flex-col items-end gap-1 flex-shrink-0">
                    <span className="text-xs text-[hsl(var(--muted))]">
                      {new Date(entry.created_at).toLocaleDateString('es-SV', { day: '2-digit', month: 'short' })}
                    </span>
                    <form action={deleteKnowledgeAction.bind(null, entry.id)}>
                      <button type="submit" className="text-xs text-[hsl(var(--muted))] hover:text-red-400 transition-colors">
                        Eliminar
                      </button>
                    </form>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
