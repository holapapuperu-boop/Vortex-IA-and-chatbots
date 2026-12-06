import { createClient } from '@/lib/supabase/server'
import { Calendar } from 'lucide-react'
import { planAllowsAppointments } from '@/lib/plans'
import { setAppointmentStatusAction } from '@/lib/portal/appointment-actions'

const STATUS: Record<string, { label: string; className: string }> = {
  pending: { label: 'Pendiente', className: 'bg-yellow-500/10 text-yellow-400' },
  confirmed: { label: 'Confirmada', className: 'bg-green-500/10 text-green-400' },
  completed: { label: 'Completada', className: 'bg-[hsl(var(--muted))]/20 text-[hsl(var(--muted))]' },
  cancelled: { label: 'Cancelada', className: 'bg-red-500/10 text-red-400' },
}

export default async function AppointmentsPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null

  const { data: membership } = await supabase
    .from('organization_members')
    .select('organization_id')
    .eq('user_id', user.id)
    .eq('status', 'active')
    .single()

  const orgId = membership?.organization_id ?? ''

  const { data: sub } = await supabase
    .from('subscriptions')
    .select('plans(name, features)')
    .eq('organization_id', orgId)
    .maybeSingle()

  if (!planAllowsAppointments(sub?.plans)) {
    return (
      <div className="p-6">
        <h1 className="text-2xl font-bold mb-2">Citas</h1>
        <div className="bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl p-10 text-center mt-6">
          <Calendar className="w-10 h-10 mx-auto mb-3 opacity-30 text-[hsl(var(--muted))]" />
          <p className="font-medium mb-1">No disponible en tu plan</p>
          <p className="text-sm text-[hsl(var(--muted))] mb-4">
            El sistema de citas está incluido desde el plan Profesional
          </p>
          <a href="/portal/subscription" className="text-[hsl(var(--brand))] text-sm hover:opacity-80 transition-opacity">
            Ver planes →
          </a>
        </div>
      </div>
    )
  }

  const { data: appointments } = await supabase
    .from('appointments')
    .select('id, customer_name, customer_contact, service, start_at, status, source')
    .eq('organization_id', orgId)
    .order('start_at', { ascending: false })
    .limit(50)

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-white">Citas</h1>
        <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
          <span className="font-mono tabular-nums">{appointments?.length ?? 0}</span> citas registradas
        </p>
      </div>

      {!appointments || appointments.length === 0 ? (
        <div className="bg-white dark:bg-[#111113] border border-black/[0.07] dark:border-white/[0.08] rounded-xl p-12 text-center">
          <Calendar className="w-10 h-10 mx-auto mb-3 opacity-30 text-zinc-400" />
          <p className="font-medium mb-1 text-zinc-900 dark:text-white">Sin citas todavía</p>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Tu asistente agendará citas cuando los clientes lo soliciten
          </p>
        </div>
      ) : (
        <div className="bg-white dark:bg-[#111113] border border-black/[0.07] dark:border-white/[0.08] rounded-xl divide-y divide-black/[0.06] dark:divide-white/[0.06]">
          {appointments.map((appt) => {
            const status = STATUS[appt.status] ?? { label: appt.status, className: '' }
            return (
              <div key={appt.id} className="flex items-center gap-3 px-4 py-3 hover:bg-[hsl(var(--surface-raised))] transition-colors">
                <div className="w-8 h-8 rounded-full bg-green-500/10 flex items-center justify-center text-xs font-medium text-green-400 flex-shrink-0">
                  {appt.customer_name.charAt(0).toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium">{appt.customer_name}</p>
                  <p className="text-xs text-[hsl(var(--muted))]">{appt.service ?? appt.customer_contact ?? '—'}</p>
                </div>
                <div className="text-right">
                  <p className="text-xs font-medium">
                    {new Date(appt.start_at).toLocaleString('es-SV', {
                      timeZone: 'America/El_Salvador', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
                    })}
                  </p>
                  <span className={`text-xs px-2 py-0.5 rounded-full ${status.className}`}>{status.label}</span>
                  {appt.source === 'assistant' && <span className="text-[10px] text-[hsl(var(--muted))] ml-1">vía asistente</span>}
                  {(appt.status === 'pending' || appt.status === 'confirmed') && (
                    <form action={setAppointmentStatusAction} className="flex gap-1 justify-end mt-1">
                      <input type="hidden" name="appointment_id" value={appt.id} />
                      {appt.status === 'pending' && <button name="status" value="confirmed" className="text-[11px] px-2 py-0.5 rounded bg-green-500/10 text-green-400 hover:opacity-80">Confirmar</button>}
                      {appt.status === 'confirmed' && <button name="status" value="completed" className="text-[11px] px-2 py-0.5 rounded bg-[hsl(var(--muted))]/20 hover:opacity-80">Completada</button>}
                      <button name="status" value="cancelled" className="text-[11px] px-2 py-0.5 rounded bg-red-500/10 text-red-400 hover:opacity-80">Cancelar</button>
                    </form>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
