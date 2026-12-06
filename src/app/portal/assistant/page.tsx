import { createClient } from '@/lib/supabase/server'
import { Bot, Settings } from 'lucide-react'
import Link from 'next/link'
import { getProviderMeta } from '@/lib/ai/catalog'

const STATUS: Record<string, { label: string; dot: string; text: string }> = {
  active: { label: 'Activo', dot: 'bg-green-400', text: 'text-green-400' },
  inactive: { label: 'Inactivo', dot: 'bg-[hsl(var(--muted))]', text: 'text-[hsl(var(--muted))]' },
  draft: { label: 'Borrador', dot: 'bg-yellow-400', text: 'text-yellow-400' },
}

export default async function AssistantPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null

  const { data: membership } = await supabase
    .from('organization_members')
    .select('organization_id')
    .eq('user_id', user.id)
    .eq('status', 'active')
    .limit(1)
    .maybeSingle()

  const orgId = membership?.organization_id ?? ''

  const [{ data: assistants }, { data: sub }] = await Promise.all([
    supabase.from('assistants').select('*').eq('organization_id', orgId).order('created_at', { ascending: false }),
    supabase.from('subscriptions').select('plans(assistant_limit)').eq('organization_id', orgId).maybeSingle(),
  ])

  const limit = sub?.plans?.assistant_limit ?? 1
  const count = assistants?.length ?? 0

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-white">Mis asistentes</h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
            <span className="font-mono tabular-nums">{count}</span> de <span className="font-mono tabular-nums">{limit}</span> asistente{limit !== 1 ? 's' : ''} de tu plan
          </p>
        </div>
      </div>

      {count === 0 ? (
        <div className="bg-white dark:bg-[#111113] border border-black/[0.07] dark:border-white/[0.08] rounded-xl p-12 text-center">
          <Bot className="w-10 h-10 mx-auto mb-3 opacity-30 text-zinc-400" />
          <p className="font-medium mb-2 text-zinc-900 dark:text-white">Sin asistentes</p>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            El equipo de VORTEX configurará tu asistente con la información de tu negocio. Escríbenos y lo dejamos listo.
          </p>
        </div>
      ) : (
        <div className="grid gap-4">
          {assistants!.map((a) => {
            const status = STATUS[a.status] ?? STATUS.inactive
            return (
              <div key={a.id} className="bg-white dark:bg-[#111113] border border-black/[0.07] dark:border-white/[0.08] rounded-xl p-5 hover:border-white/[0.14] transition-colors">
                <div className="flex items-start gap-4">
                  <div className="w-11 h-11 rounded-xl bg-rose-500/10 flex items-center justify-center flex-shrink-0">
                    <Bot className="w-5 h-5 text-[#E11D48]" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <h3 className="font-semibold tracking-tight truncate text-zinc-900 dark:text-white">{a.name}</h3>
                      <span className={`w-2 h-2 rounded-full flex-shrink-0 ${status.dot}`} />
                      <span className={`text-xs ${status.text}`}>{status.label}</span>
                    </div>
                    {a.description && <p className="text-sm text-zinc-500 dark:text-zinc-400 mb-1">{a.description}</p>}
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      {getProviderMeta(a.provider)?.label ?? a.provider} · <span className="font-mono">{a.model}</span>
                    </p>
                  </div>
                  <Link
                    href={`/portal/assistant/${a.id}`}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-black/[0.08] dark:border-white/[0.1] text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-black/[0.03] dark:hover:bg-white/[0.04] transition-colors flex-shrink-0"
                  >
                    <Settings className="w-3.5 h-3.5" />
                    Ver y probar
                  </Link>
                </div>
              </div>
            )
          })}
        </div>
      )}

      <p className="text-sm text-zinc-500 dark:text-zinc-400 text-center">
        Los asistentes los configura el equipo de VORTEX. ¿Quieres un cambio o un asistente nuevo? Contáctanos.{' '}
        <Link href="/portal/subscription" className="text-[#E11D48] hover:text-rose-400 transition-colors">
          Ver planes →
        </Link>
      </p>
    </div>
  )
}
