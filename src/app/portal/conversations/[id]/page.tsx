import Link from 'next/link'
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const CHANNEL: Record<string, string> = { web: 'Web', whatsapp: 'WhatsApp', api: 'API' }
const WHO: Record<string, string> = { user: 'Cliente', assistant: 'Asistente', human: 'Equipo', system: 'Sistema' }

/** Conversación completa. Solo lectura. El acceso lo limita RLS: un negocio nunca ve las conversaciones de otro. */
export default async function PortalConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!UUID_RE.test(id)) notFound()
  const supabase = await createClient()

  const { data: conv } = await supabase
    .from('conversations')
    .select('id, external_contact, channel, status, created_at, bot_paused')
    .eq('id', id)
    .maybeSingle()
  if (!conv) notFound()

  const { data: messages } = await supabase
    .from('messages')
    .select('id, sender_type, content, created_at')
    .eq('conversation_id', id)
    .order('created_at', { ascending: true })
    .limit(500)

  const fmt = (d: string) => new Date(d).toLocaleString('es-SV', { timeZone: 'America/El_Salvador', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })

  return (
    <div className="p-6 max-w-2xl space-y-4">
      <Link href="/portal/conversations" className="text-sm text-[hsl(var(--muted))] hover:text-[hsl(var(--foreground))] transition-colors">← Conversaciones</Link>
      <div>
        <h1 className="text-xl font-bold">{conv.external_contact ?? 'Contacto desconocido'}</h1>
        <p className="text-xs text-[hsl(var(--muted))] mt-1">
          {CHANNEL[conv.channel] ?? conv.channel} · iniciada el {fmt(conv.created_at)}
          {conv.bot_paused ? ' · el asistente está en pausa (atiende una persona)' : ''}
        </p>
      </div>
      <div className="space-y-2">
        {(messages ?? []).map((m) => {
          const mine = m.sender_type !== 'user'
          return (
            <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap break-words ${mine ? 'bg-[hsl(var(--brand))]/15' : 'bg-[hsl(var(--surface))] border border-[hsl(var(--border))]'}`}>
                <p className="text-[10px] text-[hsl(var(--muted))] mb-0.5">{WHO[m.sender_type] ?? m.sender_type} · {fmt(m.created_at)}</p>
                {m.content}
              </div>
            </div>
          )
        })}
        {(messages ?? []).length === 0 && <p className="text-sm text-[hsl(var(--muted))]">Sin mensajes.</p>}
      </div>
    </div>
  )
}
