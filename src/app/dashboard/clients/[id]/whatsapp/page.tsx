import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft, Bot, UserRound } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { setBotPausedAction } from '@/lib/dashboard/channel-actions'
import { ReplyForm } from '@/components/dashboard/channel-forms'
import { formatContact } from '@/lib/channels/wa-status'
import { UNATTENDED_LABEL } from '@/lib/notify/templates'

export const dynamic = 'force-dynamic'
const MAX_CONVERSATIONS = 25
const MAX_MESSAGES = 20

const STATUS: Record<string, string> = { open: 'Abierta', pending: 'Pide una persona', closed: 'Cerrada' }

export default async function WhatsAppConversationsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: org } = await supabase.from('organizations').select('id, name').eq('id', id).maybeSingle()
  if (!org) notFound()

  const { data: convs } = await supabase
    .from('conversations')
    .select('id, external_contact, status, bot_paused, handoff_reason, updated_at, unattended_at, unattended_reason')
    .eq('organization_id', id)
    .eq('channel', 'whatsapp')
    .order('updated_at', { ascending: false })
    .limit(MAX_CONVERSATIONS)

  const ids = (convs ?? []).map((c) => c.id)
  const { data: msgs } = ids.length
    ? await supabase.from('messages').select('conversation_id, sender_type, content, metadata, created_at').in('conversation_id', ids).order('created_at', { ascending: false }).limit(MAX_CONVERSATIONS * MAX_MESSAGES)
    : { data: null }
  type Msg = { conversation_id: string; sender_type: string; content: string; metadata: unknown }
  const byConv = new Map<string, Msg[]>()
  for (const m of msgs ?? []) {
    const list = byConv.get(m.conversation_id) ?? []
    if (list.length < MAX_MESSAGES) list.push(m)
    byConv.set(m.conversation_id, list)
  }

  return (
    <div className="p-6 space-y-5 max-w-3xl">
      <div>
        <Link href={`/dashboard/clients/${id}`} className="text-xs text-[hsl(var(--muted))] hover:underline flex items-center gap-1"><ArrowLeft className="w-3 h-3" /> {org.name}</Link>
        <h1 className="text-2xl font-bold mt-1">Conversaciones de WhatsApp</h1>
        <p className="text-sm text-[hsl(var(--muted))] mt-1">Las más recientes primero. Si una persona responde desde aquí, el asistente se pausa en esa conversación hasta que se lo devuelvas.</p>
      </div>

      {(convs ?? []).length === 0 && <div className="bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl p-8 text-center text-sm text-[hsl(var(--muted))]">Todavía no hay conversaciones de WhatsApp.</div>}

      {(convs ?? []).map((c) => {
        const list = (byConv.get(c.id) ?? []).slice().reverse()
        return (
          <details key={c.id} className="bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl group" open={c.status === 'pending' || !!c.unattended_at}>
            <summary className="flex items-center gap-3 px-4 py-3 cursor-pointer list-none">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium">{formatContact(c.external_contact)}</p>
                <p className="text-xs text-[hsl(var(--muted))]">{new Date(c.updated_at).toLocaleString('es-SV', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</p>
              </div>
              {c.unattended_at && <span className="text-xs px-2 py-0.5 rounded-full bg-red-500/10 text-red-400">Sin atender · {UNATTENDED_LABEL[c.unattended_reason ?? '']?.toLowerCase() ?? 'pendiente'}</span>}
              {c.bot_paused && <span className="text-xs px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-400">Atiende una persona</span>}
              <span className={`text-xs px-2 py-0.5 rounded-full ${c.status === 'pending' ? 'bg-yellow-500/10 text-yellow-400' : 'bg-green-500/10 text-green-400'}`}>{STATUS[c.status] ?? c.status}</span>
            </summary>
            <div className="px-4 pb-4 space-y-3 border-t border-[hsl(var(--border))] pt-3">
              <div className="space-y-1.5 max-h-80 overflow-y-auto">
                {list.map((m, i) => {
                  const human = !!(m.metadata && typeof m.metadata === 'object' && (m.metadata as { human?: boolean }).human)
                  const mine = m.sender_type === 'assistant'
                  return (
                    <div key={i} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                      <div className={`max-w-[85%] rounded-lg px-3 py-1.5 text-sm whitespace-pre-wrap ${mine ? 'bg-[hsl(var(--brand))]/15' : 'bg-[hsl(var(--surface-raised))]'}`}>
                        {mine && <span className="flex items-center gap-1 text-[10px] text-[hsl(var(--muted))] mb-0.5">{human ? <><UserRound className="w-3 h-3" /> Persona</> : <><Bot className="w-3 h-3" /> Asistente</>}</span>}
                        {m.content}
                      </div>
                    </div>
                  )
                })}
              </div>
              <form action={setBotPausedAction} className="flex items-center gap-2 text-xs">
                <input type="hidden" name="conversation_id" value={c.id} /><input type="hidden" name="organization_id" value={id} />
                <input type="hidden" name="paused" value={c.bot_paused ? '0' : '1'} />
                <button className="px-2.5 py-1 rounded border border-[hsl(var(--border))] hover:bg-[hsl(var(--surface-raised))]">{c.bot_paused ? 'Devolver al asistente' : 'Pausar al asistente'}</button>
              </form>
              <ReplyForm organizationId={id} conversationId={c.id} />
            </div>
          </details>
        )
      })}
    </div>
  )
}
