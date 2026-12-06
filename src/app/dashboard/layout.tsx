import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { AdminSidebar } from '@/components/layout/admin-sidebar'
import { AdminHeader } from '@/components/layout/admin-header'
import { AppShell } from '@/components/layout/app-shell'

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) redirect('/auth/login')

  // Obtener perfil
  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single()

  // Solo admins pueden acceder al dashboard
  if (!profile || profile.platform_role !== 'admin') {
    redirect('/portal')
  }

  // Globo del menú: descripciones de IA esperando aprobación (si falta la migración 013, simplemente no se muestra)
  const { count: reviewCount } = await supabase
    .from('catalog_items')
    .select('*', { count: 'exact', head: true })
    .eq('review_status', 'pending')
    .eq('status', 'active')

  return (
    <AppShell
      sidebar={<AdminSidebar reviewCount={reviewCount ?? 0} />}
      header={<AdminHeader profile={profile} />}
    >
      {children}
    </AppShell>
  )
}
