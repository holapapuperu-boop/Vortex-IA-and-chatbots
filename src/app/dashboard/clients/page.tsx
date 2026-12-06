import { createClient } from '@/lib/supabase/server'
import { Building2, Plus } from 'lucide-react'
import Link from 'next/link'

export default async function ClientsPage() {
  const supabase = await createClient()

  const { data: orgs, error } = await supabase
    .from('organizations')
    .select(`
      id, name, slug, status, created_at,
      subscriptions(
        status,
        current_period_end,
        plans(name, monthly_price)
      ),
      organization_members(count)
    `)
    .order('created_at', { ascending: false })

  if (error) console.error('[clientes] no se pudo cargar la lista:', error.message)

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Clientes</h1>
          <p className="text-sm text-[hsl(var(--muted))] mt-1">
            {orgs?.length ?? 0} organizaciones registradas
          </p>
        </div>
        <Link
          href="/dashboard/clients/new"
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[hsl(var(--brand))] text-white text-sm font-medium hover:opacity-90 transition-opacity"
        >
          <Plus className="w-4 h-4" />
          Nuevo cliente
        </Link>
      </div>

      {/* Tabla */}
      {!orgs || orgs.length === 0 ? (
        <div className="bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl p-12 text-center">
          <Building2 className="w-10 h-10 text-[hsl(var(--muted))] mx-auto mb-3 opacity-30" />
          <p className="font-medium mb-1">Sin clientes todavía</p>
          <p className="text-sm text-[hsl(var(--muted))] mb-4">
            Crea el primer cliente y envíale una invitación para que configure su asistente IA.
          </p>
          <Link
            href="/dashboard/clients/new"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[hsl(var(--brand))] text-white text-sm font-medium hover:opacity-90 transition-opacity"
          >
            <Plus className="w-4 h-4" />
            Crear primer cliente
          </Link>
        </div>
      ) : (
        <div className="bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl overflow-hidden">
          <table className="w-full">
            <thead>
              <tr className="border-b border-[hsl(var(--border))]">
                <th className="text-left text-xs font-medium text-[hsl(var(--muted))] px-4 py-3">Negocio</th>
                <th className="text-left text-xs font-medium text-[hsl(var(--muted))] px-4 py-3">Plan</th>
                <th className="text-left text-xs font-medium text-[hsl(var(--muted))] px-4 py-3">Miembros</th>
                <th className="text-left text-xs font-medium text-[hsl(var(--muted))] px-4 py-3">Estado</th>
                <th className="text-left text-xs font-medium text-[hsl(var(--muted))] px-4 py-3">Creado</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[hsl(var(--border))]">
              {orgs.map((org) => {
                const sub = Array.isArray(org.subscriptions) ? org.subscriptions[0] : org.subscriptions
                const plan = sub?.plans ?? null
                const memberCount = Array.isArray(org.organization_members)
                  ? (org.organization_members[0] as { count?: number } | undefined)?.count ?? 0
                  : 0

                return (
                  <tr key={org.id} className="hover:bg-[hsl(var(--surface-raised))] transition-colors">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-[hsl(var(--brand))]/10 flex items-center justify-center flex-shrink-0">
                          <span className="text-[hsl(var(--brand))] font-bold text-sm">
                            {org.name.charAt(0).toUpperCase()}
                          </span>
                        </div>
                        <div>
                          <p className="text-sm font-medium">{org.name}</p>
                          <p className="text-xs text-[hsl(var(--muted))]">{org.slug}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-sm">{plan?.name ?? '—'}</span>
                      {plan?.monthly_price != null && (
                        <p className="text-xs text-[hsl(var(--muted))]">${plan.monthly_price}/mes</p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-sm">{memberCount}</span>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={org.status} />
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-xs text-[hsl(var(--muted))]">
                        {new Date(org.created_at).toLocaleDateString('es-SV', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <Link
                        href={`/dashboard/clients/${org.id}`}
                        className="text-xs text-[hsl(var(--brand))] hover:opacity-80 transition-opacity"
                      >
                        Ver →
                      </Link>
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

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; className: string }> = {
    active: { label: 'Activo', className: 'bg-green-500/10 text-green-400' },
    suspended: { label: 'Suspendido', className: 'bg-red-500/10 text-red-400' },
    cancelled: { label: 'Cancelado', className: 'bg-[hsl(var(--muted))]/20 text-[hsl(var(--muted))]' },
  }
  const { label, className } = map[status] ?? { label: status, className: 'bg-[hsl(var(--muted))]/20 text-[hsl(var(--muted))]' }
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${className}`}>
      {label}
    </span>
  )
}
