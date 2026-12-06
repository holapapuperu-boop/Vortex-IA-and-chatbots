import { createClient } from '@/lib/supabase/server'
import Link from 'next/link'
import { MessageSquare } from 'lucide-react'

const STATUS: Record<string, { label: string; className: string }> = {
  open: { label: 'Abierta', className: 'bg-green-500/10 text-green-400' },
  pending: { label: 'Pendiente', className: 'bg-yellow-500/10 text-yellow-400' },
  closed: { label: 'Cerrada', className: 'bg-[hsl(var(--muted))]/20 text-[hsl(var(--muted))]' },
}

const CHANNEL: Record<string, string> = { web: 'Web', whatsapp: 'WhatsApp', api: 'API' }

export default async function ConversationsPage() {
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

  const { data: conversations } = await supabase
    .from('conversations')
    .select('id, external_contact, channel, status, created_at, messages(count)')
    .eq('organization_id', orgId ?? '')
    .order('created_at', { ascending: false })
    .limit(50)

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-white">Conversaciones</h1>
        <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
          <span className="font-mono tabular-nums">{conversations?.length ?? 0}</span> conversaciones
        </p>
      </div>

      {!conversations || conversations.length === 0 ? (
        <div className="bg-white dark:bg-[#111113] border border-black/[0.07] dark:border-white/[0.08] rounded-xl p-12 text-center">
          <MessageSquare className="w-10 h-10 mx-auto mb-3 opacity-30 text-zinc-400" />
          <p className="font-medium mb-1 text-zinc-900 dark:text-white">Sin conversaciones todavía</p>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Aparecerán aquí cuando tu asistente empiece a atender clientes
          </p>
        </div>
      ) : (
        <div className="bg-white dark:bg-[#111113] border border-black/[0.07] dark:border-white/[0.08] rounded-xl divide-y divide-black/[0.06] dark:divide-white/[0.06]">
          {conversations.map((conv) => {
            const msgCount = conv.messages?.[0]?.count ?? 0
            const status = STATUS[conv.status] ?? { label: conv.status, className: '' }
            return (
              <Link key={conv.id} href={`/portal/conversations/${conv.id}`} className="flex items-center gap-3.5 px-5 py-3.5 hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors">
                <div className="w-8 h-8 rounded-full border border-black/[0.06] dark:border-white/[0.08] bg-black/[0.03] dark:bg-white/[0.04] flex items-center justify-center font-mono text-xs font-medium text-zinc-700 dark:text-zinc-200 flex-shrink-0">
                  {(conv.external_contact ?? '?').charAt(0).toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium">{conv.external_contact ?? 'Contacto desconocido'}</p>
                  <p className="text-xs text-[hsl(var(--muted))]">
                    {CHANNEL[conv.channel] ?? conv.channel} · {msgCount} mensajes
                  </p>
                </div>
                <div className="text-right">
                  <span className={`text-xs px-2 py-0.5 rounded-full ${status.className}`}>{status.label}</span>
                  <p className="text-xs text-[hsl(var(--muted))] mt-1">
                    {new Date(conv.created_at).toLocaleDateString('es-SV', { day: '2-digit', month: 'short' })}
                  </p>
                </div>
              </Link>
            )
          })}
        </div>
      )}
    </div>
  )
}
