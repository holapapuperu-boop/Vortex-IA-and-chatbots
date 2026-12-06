import { createClient } from '@/lib/supabase/server'
import { ClientOverview } from '@/components/portal/client-overview'
import { getClientStats } from '@/lib/analytics/client-stats'

export default async function PortalPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null

  const { data: membership } = await supabase
    .from('organization_members')
    .select('organization_id, organizations(name)')
    .eq('user_id', user.id)
    .eq('status', 'active')
    .single()

  if (!membership) return null
  const stats = await getClientStats(membership.organization_id, membership.organizations?.name ?? 'Tu negocio')
  return <ClientOverview stats={stats} />
}
