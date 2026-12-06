import { createClient } from '@/lib/supabase/server'
import { Mail, Clock, CheckCircle, XCircle } from 'lucide-react'

export default async function InvitationsPage() {
  const supabase = await createClient()

  const { data: invitations } = await supabase
    .from('invitations')
    .select(`
      *,
      organizations(name),
      profiles!invitations_created_by_fkey(full_name, email)
    `)
    .order('created_at', { ascending: false })

  const now = new Date()
  type InvitationRow = NonNullable<typeof invitations>[number]

  function getStatus(inv: InvitationRow): 'accepted' | 'expired' | 'pending' {
    if (inv.accepted_at) return 'accepted'
    if (new Date(inv.expires_at) < now) return 'expired'
    return 'pending'
  }

  const statusConfig = {
    pending: { label: 'Pendiente', icon: Clock, className: 'bg-yellow-500/10 text-yellow-400' },
    accepted: { label: 'Aceptada', icon: CheckCircle, className: 'bg-green-500/10 text-green-400' },
    expired: { label: 'Expirada', icon: XCircle, className: 'bg-[hsl(var(--muted))]/20 text-[hsl(var(--muted))]' },
  }

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Invitaciones</h1>
        <p className="text-sm text-[hsl(var(--muted))] mt-1">
          Historial de invitaciones enviadas
        </p>
      </div>

      {!invitations || invitations.length === 0 ? (
        <div className="bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl p-12 text-center">
          <Mail className="w-10 h-10 mx-auto mb-3 opacity-30 text-[hsl(var(--muted))]" />
          <p className="font-medium mb-1">Sin invitaciones</p>
          <p className="text-sm text-[hsl(var(--muted))]">
            Las invitaciones se crean desde la página de detalle de cada cliente.
          </p>
        </div>
      ) : (
        <div className="bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl overflow-hidden">
          <table className="w-full">
            <thead>
              <tr className="border-b border-[hsl(var(--border))]">
                <th className="text-left text-xs font-medium text-[hsl(var(--muted))] px-4 py-3">Email invitado</th>
                <th className="text-left text-xs font-medium text-[hsl(var(--muted))] px-4 py-3">Organización</th>
                <th className="text-left text-xs font-medium text-[hsl(var(--muted))] px-4 py-3">Rol</th>
                <th className="text-left text-xs font-medium text-[hsl(var(--muted))] px-4 py-3">Estado</th>
                <th className="text-left text-xs font-medium text-[hsl(var(--muted))] px-4 py-3">Enviada</th>
                <th className="text-left text-xs font-medium text-[hsl(var(--muted))] px-4 py-3">Vence</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[hsl(var(--border))]">
              {invitations.map((inv) => {
                const status = getStatus(inv)
                const { label, icon: Icon, className } = statusConfig[status]
                return (
                  <tr key={inv.id} className="hover:bg-[hsl(var(--surface-raised))] transition-colors">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <Mail className="w-3.5 h-3.5 text-[hsl(var(--muted))] flex-shrink-0" />
                        <span className="text-sm">{inv.email}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-sm">{inv.organizations?.name ?? '—'}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-sm capitalize">{inv.role}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium ${className}`}>
                        <Icon className="w-3 h-3" />
                        {label}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-xs text-[hsl(var(--muted))]">
                        {new Date(inv.created_at).toLocaleDateString('es-SV', { day: '2-digit', month: 'short' })}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`text-xs ${new Date(inv.expires_at) < now && !inv.accepted_at ? 'text-red-400' : 'text-[hsl(var(--muted))]'}`}>
                        {new Date(inv.expires_at).toLocaleDateString('es-SV', { day: '2-digit', month: 'short' })}
                      </span>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
