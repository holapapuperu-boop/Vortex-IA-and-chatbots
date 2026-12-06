import { createClient } from '@/lib/supabase/server'
import { Shield, User } from 'lucide-react'

export default async function UsersPage() {
  const supabase = await createClient()

  const { data: profiles } = await supabase
    .from('profiles')
    .select(`
      *,
      organization_members(
        role, status,
        organizations(name)
      )
    `)
    .order('created_at', { ascending: false })

  const admins = (profiles ?? []).filter(p => p.platform_role === 'admin')
  const clients = (profiles ?? []).filter(p => p.platform_role === 'client')

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Usuarios</h1>
        <p className="text-sm text-[hsl(var(--muted))] mt-1">
          {admins.length} admin{admins.length !== 1 ? 's' : ''} · {clients.length} cliente{clients.length !== 1 ? 's' : ''}
        </p>
      </div>

      {/* Admins */}
      <section>
        <div className="flex items-center gap-2 mb-3">
          <Shield className="w-4 h-4 text-[hsl(var(--brand))]" />
          <h2 className="font-semibold text-sm">Administradores</h2>
        </div>
        <div className="bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl divide-y divide-[hsl(var(--border))]">
          {admins.length === 0 ? (
            <div className="p-6 text-center text-sm text-[hsl(var(--muted))]">Sin admins</div>
          ) : (
            admins.map(profile => (
              <UserRow key={profile.id} profile={profile} isAdmin />
            ))
          )}
        </div>
      </section>

      {/* Clientes */}
      <section>
        <div className="flex items-center gap-2 mb-3">
          <User className="w-4 h-4 text-blue-400" />
          <h2 className="font-semibold text-sm">Clientes</h2>
        </div>
        <div className="bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl divide-y divide-[hsl(var(--border))]">
          {clients.length === 0 ? (
            <div className="p-6 text-center text-sm text-[hsl(var(--muted))]">
              Sin clientes registrados todavía
            </div>
          ) : (
            clients.map(profile => (
              <UserRow key={profile.id} profile={profile} />
            ))
          )}
        </div>
      </section>
    </div>
  )
}

interface ProfileWithMembership {
  id: string
  full_name: string | null
  email: string
  platform_role: string
  organization_members?: Array<{
    role: string
    status: string
    organizations: { name: string } | null
  }> | null
}

function UserRow({ profile, isAdmin = false }: { profile: ProfileWithMembership; isAdmin?: boolean }) {
  const member = Array.isArray(profile.organization_members) ? profile.organization_members[0] : null
  const orgName = member?.organizations?.name

  return (
    <div className="flex items-center gap-3 px-4 py-3 hover:bg-[hsl(var(--surface-raised))] transition-colors">
      <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium flex-shrink-0 ${
        isAdmin ? 'bg-[hsl(var(--brand))]/10 text-[hsl(var(--brand))]' : 'bg-blue-500/10 text-blue-400'
      }`}>
        {(profile.full_name ?? profile.email ?? '?').charAt(0).toUpperCase()}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium truncate">{profile.full_name ?? '—'}</p>
        <p className="text-xs text-[hsl(var(--muted))] truncate">{profile.email}</p>
      </div>
      {orgName && (
        <span className="text-xs text-[hsl(var(--muted))] truncate max-w-[140px]">{orgName}</span>
      )}
      <span className={`text-xs px-2 py-0.5 rounded-full flex-shrink-0 ${
        isAdmin
          ? 'bg-[hsl(var(--brand))]/10 text-[hsl(var(--brand))]'
          : 'bg-blue-500/10 text-blue-400'
      }`}>
        {isAdmin ? 'Admin' : member?.role ?? 'Cliente'}
      </span>
    </div>
  )
}
