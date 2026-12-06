import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { getMessageQuota } from '@/lib/ai/quota'
import { isSubscriptionExpired } from '@/lib/payments/period'
import { dayLabel, sum } from './bucket'
import type { ClientStats, DayPoint, MilestoneItem } from './types'

const TZ = 'America/El_Salvador'
const hourFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: TZ,
  hour: 'numeric',
  hour12: false,
  weekday: 'short',
})

/** Determina si un timestamp cayó fuera de horario laboral (L-V 08:00-18:00 hora local). */
function isAfterHours(iso: string): boolean {
  const parts = hourFmt.formatToParts(new Date(iso))
  const weekday = parts.find((p) => p.type === 'weekday')?.value ?? ''
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '12')
  if (weekday === 'Sat' || weekday === 'Sun') return true
  return hour < 8 || hour >= 18
}

function buildMilestones(totals: {
  conversations: number
  replies: number
  appointments: number
  leads: number
}): MilestoneItem[] {
  const list: MilestoneItem[] = [
    {
      id: 'first-conv',
      label: 'Primera conversación',
      detail: 'Tu asistente atendió su primer contacto',
      achieved: totals.conversations >= 1,
    },
    {
      id: 'first-lead',
      label: 'Primera oportunidad capturada',
      detail: 'Se registró la primera solicitud de cliente',
      achieved: totals.leads >= 1,
    },
    {
      id: 'first-appt',
      label: 'Primera cita generada',
      detail: 'El asistente agendó su primera cita',
      achieved: totals.appointments >= 1,
    },
    {
      id: '100-convs',
      label: '100 conversaciones atendidas',
      detail: 'Volumen sostenido de atención automática',
      achieved: totals.conversations >= 100,
    },
    {
      id: '500-replies',
      label: '500 respuestas enviadas',
      detail: 'Más de 16 horas de atención estimada liberadas',
      achieved: totals.replies >= 500,
    },
  ]
  return list.filter((m) => m.achieved)
}

/** Estadísticas del portal de un cliente. Usa el cliente con RLS: solo ve su organización. */
export async function getClientStats(orgId: string, orgName: string): Promise<ClientStats> {
  const supabase = await createClient()
  const since30 = new Date(Date.now() - 30 * 864e5).toISOString()

  const [
    activity,
    convRows,
    subRes,
    plansRes,
    assistantsRes,
    knowledgeRes,
    quota,
    leadsRes,
    unattendedRes,
    lifetimeLeadsRes,
  ] = await Promise.all([
    supabase.rpc('org_daily_activity', { p_org: orgId, p_days: 365 }),
    supabase
      .from('conversations')
      .select('id, external_contact, channel, status, created_at')
      .eq('organization_id', orgId)
      .gte('created_at', since30)
      .order('created_at', { ascending: false })
      .limit(1000),
    supabase
      .from('subscriptions')
      .select('status, current_period_end, payment_link_url, plans(name, monthly_price, message_limit)')
      .eq('organization_id', orgId)
      .maybeSingle(),
    supabase.from('plans').select('name, monthly_price, message_limit').eq('status', 'active').order('monthly_price'),
    supabase.from('assistants').select('id, name, status').eq('organization_id', orgId).order('created_at').limit(5),
    supabase.from('knowledge_entries').select('*', { count: 'exact', head: true }).eq('organization_id', orgId),
    getMessageQuota(orgId),
    supabase
      .from('leads')
      .select('id', { count: 'exact', head: true })
      .eq('organization_id', orgId)
      .gte('created_at', since30),
    supabase
      .from('conversations')
      .select('id', { count: 'exact', head: true })
      .eq('organization_id', orgId)
      .not('unattended_at', 'is', null),
    supabase
      .from('leads')
      .select('id', { count: 'exact', head: true })
      .eq('organization_id', orgId),
  ])

  const history: DayPoint[] = (activity.data ?? []).map((r) => ({
    date: r.day,
    label: dayLabel(r.day),
    conversations: r.conversations,
    replies: r.replies,
    appointments: r.appointments,
  }))
  const days = history.slice(-30)
  const prev = history.slice(-60, -30)

  const convs = convRows.data ?? []
  const channelCount = new Map<string, number>()
  let afterHoursCount = 0
  for (const c of convs) {
    const name = c.channel ? c.channel.charAt(0).toUpperCase() + c.channel.slice(1) : 'Otro'
    channelCount.set(name, (channelCount.get(name) ?? 0) + 1)
    if (c.created_at && isAfterHours(c.created_at)) {
      afterHoursCount += 1
    }
  }

  const sub = subRes.data
  const plan = sub?.plans ?? null
  const nextPlan = plan ? (plansRes.data ?? []).find((p) => p.monthly_price > plan.monthly_price) ?? null : null

  const lifetimeTotals = {
    conversations: sum(history.map((d) => d.conversations)),
    replies: sum(history.map((d) => d.replies)),
    appointments: sum(history.map((d) => d.appointments)),
    leads: lifetimeLeadsRes.count ?? 0,
  }

  return {
    orgName,
    days,
    history,
    totals: {
      conversations: sum(days.map((d) => d.conversations)),
      replies: sum(days.map((d) => d.replies)),
      appointments: sum(days.map((d) => d.appointments)),
      contacts: new Set(convs.map((c) => c.external_contact).filter(Boolean)).size,
    },
    previous: {
      conversations: sum(prev.map((d) => d.conversations)),
      replies: sum(prev.map((d) => d.replies)),
      appointments: sum(prev.map((d) => d.appointments)),
    },
    channels: [...channelCount.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value),
    usage: { used: quota.used, limit: quota.limit },
    plan: plan ? { name: plan.name, price: plan.monthly_price } : null,
    nextPlan: nextPlan ? { name: nextPlan.name, price: nextPlan.monthly_price, messageLimit: nextPlan.message_limit } : null,
    subscription: sub
      ? {
          status: sub.status,
          periodEnd: sub.current_period_end,
          expired: isSubscriptionExpired(sub.status, sub.current_period_end),
          paymentLinkUrl: sub.payment_link_url,
        }
      : null,
    recent: convs.slice(0, 6).map((c) => ({
      id: c.id,
      contact: c.external_contact ?? 'Contacto sin nombre',
      channel: c.channel ?? '—',
      status: c.status,
      createdAt: c.created_at,
    })),
    assistants: assistantsRes.data ?? [],
    knowledgeCount: knowledgeRes.count ?? 0,
    leadsCount: leadsRes.count ?? 0,
    afterHoursCount,
    unattendedCount: unattendedRes.count ?? 0,
    lastActivityAt: convs[0]?.created_at ?? null,
    milestones: buildMilestones(lifetimeTotals),
  }
}
