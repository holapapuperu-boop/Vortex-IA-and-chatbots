import { dayKey, dayLabel, monthLabel } from './bucket'
import type { AdminStats, ClientStats, DayPoint } from './types'

/** PRNG determinista: la demo se ve igual en cada carga. */
function rng(seed: number) {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296
    return s / 4294967296
  }
}

function days(n: number, seed: number, base: number): DayPoint[] {
  const rand = rng(seed)
  const now = Date.now()
  return Array.from({ length: n }, (_, i) => {
    const key = dayKey(new Date(now - (n - 1 - i) * 864e5))
    const dow = new Date(`${key}T12:00:00Z`).getUTCDay()
    const weekend = dow === 0 || dow === 6 ? 0.6 : 1
    const growth = 0.75 + (i / n) * 0.5 // tendencia al alza
    const conversations = Math.max(1, Math.round(base * weekend * growth * (0.7 + rand() * 0.6)))
    const replies = Math.round(conversations * (2.6 + rand() * 1.4))
    const appointments = Math.round(conversations * (0.12 + rand() * 0.08))
    return { date: key, label: dayLabel(key), conversations, replies, appointments }
  })
}

export function demoClientStats(): ClientStats {
  const history = days(180, 7, 14)
  const d = history.slice(-30)
  const prev = history.slice(-60, -30)
  const sum = (a: DayPoint[], k: 'conversations' | 'replies' | 'appointments') => a.reduce((t, x) => t + x[k], 0)
  const t = (k: 'conversations' | 'replies' | 'appointments') => sum(d, k)
  const now = Date.now()
  const contacts = ['Ana M.', 'Carlos R.', 'Lucía P.', 'Jorge H.', 'María F.', 'Roberto S.']
  const channels = ['WhatsApp', 'WhatsApp', 'Web', 'WhatsApp', 'Instagram', 'Web']
  return {
    orgName: 'Clínica Dental Sonrisa',
    days: d,
    history,
    totals: {
      conversations: t('conversations'),
      replies: t('replies'),
      appointments: t('appointments'),
      contacts: Math.round(t('conversations') * 0.78),
    },
    previous: { conversations: sum(prev, 'conversations'), replies: sum(prev, 'replies'), appointments: sum(prev, 'appointments') },
    channels: [
      { name: 'WhatsApp', value: Math.round(t('conversations') * 0.62) },
      { name: 'Web', value: Math.round(t('conversations') * 0.24) },
      { name: 'Instagram', value: Math.round(t('conversations') * 0.14) },
    ],
    usage: { used: 1620, limit: 2000 },
    plan: { name: 'Profesional', price: 99 },
    nextPlan: { name: 'Empresa', price: 199, messageLimit: 10000 },
    subscription: { status: 'active', periodEnd: new Date(now + 12 * 864e5).toISOString(), expired: false, paymentLinkUrl: null },
    recent: contacts.map((c, i) => ({
      id: `demo-${i}`,
      contact: c,
      channel: channels[i],
      status: i === 0 ? 'open' : 'closed',
      createdAt: new Date(now - (i * 47 + 9) * 60000).toISOString(),
    })),
    assistants: [
      { id: 'demo-a1', name: 'Asistente de citas', status: 'active' },
      { id: 'demo-a2', name: 'Preguntas frecuentes', status: 'active' },
    ],
    knowledgeCount: 18,
    leadsCount: 34,
    afterHoursCount: Math.round(t('conversations') * 0.38),
    unattendedCount: 0,
    lastActivityAt: new Date(now - 9 * 60000).toISOString(),
    milestones: [
      { id: 'first-conv', label: 'Primera conversación', detail: 'Tu asistente atendió su primer contacto', achieved: true },
      { id: 'first-lead', label: 'Primera oportunidad capturada', detail: 'Se registró la primera solicitud de cliente', achieved: true },
      { id: 'first-appt', label: 'Primera cita generada', detail: 'El asistente agendó su primera cita', achieved: true },
      { id: '100-convs', label: '100 conversaciones atendidas', detail: 'Volumen sostenido de atención automática', achieved: true },
      { id: '500-replies', label: '500 respuestas enviadas', detail: 'Más de 16 horas de atención estimada liberadas', achieved: true },
    ],
  }
}

export function demoAdminStats(): AdminStats {
  const d = days(30, 11, 70).map(({ date, label, conversations, replies }) => ({ date, label, conversations, replies }))
  const now = new Date()
  const revenue = [297, 446, 595, 743, 891, 1089]
  const revenueByMonth = revenue.map((amount, i) => {
    const m = new Date(now.getFullYear(), now.getMonth() - (5 - i), 1)
    const month = `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`
    return { month, label: monthLabel(month), amount }
  })
  const rows: Array<[string, string, number, string, number, number, AdminStats['orgs'][number]['health'], number]> = [
    ['Clínica Dental Sonrisa', 'Profesional', 99, 'active', 1620, 2000, 'upsell', 12],
    ['Pupusería La Bendición', 'Básico', 49, 'active', 310, 1000, 'ok', 20],
    ['Taller Mecánico Rivas', 'Básico', 49, 'active', 38, 1000, 'low_usage', 8],
    ['Boutique Esmeralda', 'Profesional', 99, 'active', 880, 2000, 'ok', 25],
    ['Inmobiliaria Cuscatlán', 'Empresa', 199, 'active', 3400, 10000, 'ok', 5],
    ['Gimnasio Fuerza Total', 'Básico', 49, 'trialing', 120, 1000, 'trial_ending', 3],
    ['Veterinaria Mascotas Felices', 'Profesional', 99, 'active', 1710, 2000, 'upsell', 17],
    ['Óptica Visión Clara', 'Básico', 49, 'past_due', 0, 1000, 'expired', -4],
  ]
  return {
    mrr: 641,
    trialPotential: 49,
    activeClients: 7,
    totalClients: 8,
    trialing: 1,
    collectedThisMonth: 1089,
    collectedLastMonth: 891,
    repliesThisMonth: rows.reduce((t, r) => t + r[4], 0),
    revenueByMonth,
    days: d,
    planMix: [
      { name: 'Básico', value: 4 },
      { name: 'Profesional', value: 3 },
      { name: 'Empresa', value: 1 },
    ],
    orgs: rows.map(([name, plan, price, status, used, limit, health, daysLeft], i) => ({
      id: `demo-${i}`,
      name,
      plan,
      price,
      status,
      periodEnd: new Date(Date.now() + daysLeft * 864e5).toISOString(),
      used,
      limit,
      pct: Math.round((used / limit) * 100),
      health,
    })),
    recentOrgs: rows.slice(0, 5).map(([name, plan], i) => ({ id: `demo-${i}`, name, status: 'active', planName: plan })),
  }
}
