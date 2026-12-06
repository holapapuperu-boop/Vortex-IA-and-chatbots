import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { isSubscriptionExpired } from '@/lib/payments/period'
import { dayLabel, monthLabel } from './bucket'
import type { AdminOrgRow, AdminStats, OrgHealth } from './types'

const DAY = 864e5

/** Estadísticas de toda la plataforma. Solo se llama desde páginas del panel admin (ya protegidas por layout). */
export async function getAdminStats(): Promise<AdminStats> {
  const admin = createAdminClient()
  const now = new Date()
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString()

  const [orgsRes, subsRes, usageRes, revenueRes, activityRes] = await Promise.all([
    admin.from('organizations').select('id, name, status, created_at').order('created_at', { ascending: false }),
    admin.from('subscriptions').select('organization_id, status, current_period_end, plans(name, monthly_price, message_limit)'),
    admin.rpc('platform_org_usage', { p_since: monthStart }),
    admin.rpc('platform_revenue_by_month', { p_months: 6 }),
    admin.rpc('platform_daily_activity', { p_days: 30 }),
  ])

  const orgs = orgsRes.data ?? []
  const subByOrg = new Map((subsRes.data ?? []).map((s) => [s.organization_id, s]))
  const usageByOrg = new Map((usageRes.data ?? []).map((u) => [u.organization_id, u]))

  let mrr = 0
  let trialPotential = 0
  let activeClients = 0
  let trialing = 0
  const planCount = new Map<string, number>()
  const rows: AdminOrgRow[] = []

  for (const org of orgs) {
    const sub = subByOrg.get(org.id)
    const plan = sub?.plans ?? null
    const used = usageByOrg.get(org.id)?.replies ?? 0
    const limit = plan?.message_limit ?? 0
    const pct = limit > 0 ? Math.round((used / limit) * 100) : 0
    const expired = sub ? isSubscriptionExpired(sub.status, sub.current_period_end) : false
    const ageDays = (now.getTime() - new Date(org.created_at).getTime()) / DAY
    const daysLeft = sub?.current_period_end ? (new Date(sub.current_period_end).getTime() - now.getTime()) / DAY : null

    if (sub && org.status === 'active') {
      if (sub.status === 'active' && !expired) {
        mrr += plan?.monthly_price ?? 0
        activeClients++
        if (plan) planCount.set(plan.name, (planCount.get(plan.name) ?? 0) + 1)
      } else if (sub.status === 'trialing' && !expired) {
        trialing++
        trialPotential += plan?.monthly_price ?? 0
        if (plan) planCount.set(plan.name, (planCount.get(plan.name) ?? 0) + 1)
      }
    }

    let health: OrgHealth = 'ok'
    if (!sub || expired || sub.status === 'past_due' || sub.status === 'cancelled') health = 'expired'
    else if (sub.status === 'trialing' && daysLeft !== null && daysLeft <= 7) health = 'trial_ending'
    else if (pct >= 80) health = 'upsell'
    else if (sub.status === 'active' && pct < 10 && ageDays > 14) health = 'low_usage'

    rows.push({
      id: org.id,
      name: org.name,
      plan: plan?.name ?? 'Sin plan',
      price: plan?.monthly_price ?? 0,
      status: expired ? 'expired' : sub?.status ?? 'none',
      periodEnd: sub?.current_period_end ?? null,
      used,
      limit,
      pct,
      health,
    })
  }

  const revenue = (revenueRes.data ?? []).map((r) => ({ month: r.month, label: monthLabel(r.month), amount: Number(r.amount) }))
  const days = (activityRes.data ?? []).map((r) => ({ date: r.day, label: dayLabel(r.day), conversations: r.conversations, replies: r.replies }))

  const planOf = (id: string) => rows.find((r) => r.id === id)?.plan ?? 'Sin plan'

  return {
    mrr,
    trialPotential,
    activeClients,
    totalClients: orgs.length,
    trialing,
    collectedThisMonth: revenue.at(-1)?.amount ?? 0,
    collectedLastMonth: revenue.at(-2)?.amount ?? 0,
    repliesThisMonth: [...usageByOrg.values()].reduce((t, u) => t + u.replies, 0),
    revenueByMonth: revenue,
    days,
    planMix: [...planCount.entries()].map(([name, value]) => ({ name, value })),
    orgs: rows,
    recentOrgs: orgs.slice(0, 5).map((o) => ({ id: o.id, name: o.name, status: o.status, planName: planOf(o.id) })),
  }
}
