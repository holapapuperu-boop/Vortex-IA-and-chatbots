import { createClient } from '@/lib/supabase/server'
import { Inbox, Mail, Phone } from 'lucide-react'
import { setLeadStatusAction } from '@/lib/portal/lead-actions'

const REASON: Record<string, string> = {
  venta: 'Quiere comprar',
  cita: 'Quiere una cita',
  queja: 'Queja',
  consulta: 'Consulta',
  otra: 'Otro',
}
const STATUS: Record<string, { label: string; className: string }> = {
  new: { label: 'Nueva', className: 'bg-amber-500/10 text-amber-400' },
  contacted: { label: 'Contactada', className: 'bg-emerald-500/10 text-emerald-400' },
  closed: { label: 'Cerrada', className: 'bg-white/[0.06] text-zinc-400' },
}

export default async function LeadsPage() {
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

  const { data: leads, error } = await supabase
    .from('leads')
    .select('id, reason, name, phone, email, note, status, created_at')
    .eq('organization_id', membership?.organization_id ?? '')
    .order('created_at', { ascending: false })
    .limit(200)

  const pendingCount = (leads ?? []).filter((l) => l.status === 'new').length

  return (
    <div className="p-6 space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold">Solicitudes</h1>
        <p className="text-sm text-[hsl(var(--muted))] mt-1">
          Personas que dejaron sus datos para que las contactes{pendingCount > 0 ? ` · ${pendingCount} sin atender` : ''}.
        </p>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-yellow-500/10 border border-yellow-500/20 text-xs text-yellow-300">
          Esta sección todavía no está activada. Pide al equipo de VORTEX que la habilite.
        </div>
      )}

      {!error && (leads ?? []).length === 0 ? (
        <div className="bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl p-12 text-center">
          <Inbox className="w-10 h-10 mx-auto mb-3 opacity-30 text-[hsl(var(--muted))]" />
          <p className="font-medium mb-1">Aún no hay solicitudes</p>
          <p className="text-sm text-[hsl(var(--muted))]">
            Cuando tu asistente pase una conversación a una persona y el cliente deje sus datos, aparecerá aquí.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {(leads ?? []).map((l) => {
            const st = STATUS[l.status] ?? STATUS.new
            return (
              <div key={l.id} className="bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl p-4">
                <div className="flex flex-wrap items-center gap-2 mb-2">
                  <span className="font-semibold">{l.name ?? 'Sin nombre'}</span>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-[hsl(var(--brand))]/10 text-[hsl(var(--brand))]">
                    {REASON[l.reason] ?? 'Otro'}
                  </span>
                  <span className={`text-xs px-2 py-0.5 rounded-full ${st.className}`}>{st.label}</span>
                  <span className="text-xs text-[hsl(var(--muted))] ml-auto">
                    {new Date(l.created_at).toLocaleString('es-SV', { dateStyle: 'medium', timeStyle: 'short' })}
                  </span>
                </div>
                <div className="flex flex-wrap gap-4 text-sm mb-2">
                  {l.phone && (
                    <a href={`tel:${l.phone.replace(/[^\d+]/g, '')}`} className="flex items-center gap-1.5 text-[hsl(var(--brand))] hover:underline">
                      <Phone className="w-3.5 h-3.5" /> {l.phone}
                    </a>
                  )}
                  {l.email && (
                    <a href={`mailto:${l.email}`} className="flex items-center gap-1.5 text-[hsl(var(--brand))] hover:underline">
                      <Mail className="w-3.5 h-3.5" /> {l.email}
                    </a>
                  )}
                </div>
                {l.note && <p className="text-sm text-[hsl(var(--muted))] mb-3">“{l.note}”</p>}
                <form action={setLeadStatusAction} className="flex gap-2">
                  <input type="hidden" name="lead_id" value={l.id} />
                  {l.status !== 'contacted' && (
                    <button name="status" value="contacted" className="px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs font-medium hover:bg-[hsl(var(--surface-raised))]">
                      Marcar contactada
                    </button>
                  )}
                  {l.status !== 'closed' && (
                    <button name="status" value="closed" className="px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs font-medium hover:bg-[hsl(var(--surface-raised))]">
                      Cerrar
                    </button>
                  )}
                  {l.status !== 'new' && (
                    <button name="status" value="new" className="px-3 py-1.5 rounded-lg text-xs text-[hsl(var(--muted))] hover:text-[hsl(var(--foreground))]">
                      Reabrir
                    </button>
                  )}
                </form>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
