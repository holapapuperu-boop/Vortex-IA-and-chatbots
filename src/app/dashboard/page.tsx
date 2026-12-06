import Link from 'next/link'
import { AdminOverview } from '@/components/dashboard/admin-overview'
import { getAdminStats } from '@/lib/analytics/admin-stats'

export default async function DashboardPage() {
  const stats = await getAdminStats()
  return (
    <>
      <AdminOverview stats={stats} />
      {stats.totalClients === 0 && (
        <p className="px-6 pb-6 text-sm text-[hsl(var(--muted))]">
          Todavía no hay datos reales. <Link href="/dashboard/preview" className="font-medium text-[hsl(var(--brand))]">Mira cómo se ve con datos de ejemplo</Link>.
        </p>
      )}
    </>
  )
}
