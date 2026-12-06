import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { ClientSidebar } from '@/components/layout/client-sidebar'
import { ClientHeader } from '@/components/layout/client-header'
import { AppShell } from '@/components/layout/app-shell'

export default async function PortalLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) redirect('/auth/login')

  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single()

  if (!profile) redirect('/auth/login')

  // Si es admin, redirigir al panel admin
  if (profile.platform_role === 'admin') {
    redirect('/dashboard')
  }

  // Obtener organización del cliente
  const { data: membership } = await supabase
    .from('organization_members')
    .select('*, organizations(*)')
    .eq('user_id', user.id)
    .eq('status', 'active')
    .single()

  if (!membership) {
    // Sin organización asignada
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="text-center">
          <h2 className="text-lg font-semibold">Sin organización asignada</h2>
          <p className="text-sm text-[hsl(var(--muted))] mt-1">
            Contacta a VORTEX para activar tu cuenta.
          </p>
        </div>
      </div>
    )
  }

  // Solicitudes sin atender (si la migración 011 aún no está aplicada, el conteo falla y simplemente no se muestra)
  const { count: newLeads } = await supabase
    .from('leads')
    .select('id', { count: 'exact', head: true })
    .eq('organization_id', membership.organization_id)
    .eq('status', 'new')

  // Conversaciones de WhatsApp sin atender (migración 021; si falta, el conteo falla y no se muestra)
  const { count: pendingChats } = await supabase
    .from('conversations')
    .select('id', { count: 'exact', head: true })
    .eq('organization_id', membership.organization_id)
    .not('unattended_at', 'is', null)

  return (
    <AppShell
      sidebar={<ClientSidebar organization={membership.organizations} newLeads={newLeads ?? 0} pendingChats={pendingChats ?? 0} />}
      header={<ClientHeader profile={profile} organization={membership.organizations} pushKey={process.env.VAPID_PUBLIC_KEY?.trim() || null} />}
    >
      {children}
    </AppShell>
  )
}
