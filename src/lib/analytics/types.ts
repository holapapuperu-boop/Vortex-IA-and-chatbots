export interface DayPoint {
  date: string // YYYY-MM-DD (hora de El Salvador)
  label: string // "14 nov"
  conversations: number
  replies: number
  appointments: number
}

export interface MilestoneItem {
  id: string
  label: string
  detail: string
  achieved: boolean
}

export interface ClientStats {
  orgName: string
  /** Últimos 30 días, del más antiguo al más reciente */
  days: DayPoint[]
  /** Historial completo disponible (hasta 365 días) para 7d / 30d / 90d / Este año */
  history?: DayPoint[]
  totals: { conversations: number; replies: number; appointments: number; contacts: number }
  /** Los 30 días anteriores, para calcular variación */
  previous: { conversations: number; replies: number; appointments: number }
  channels: { name: string; value: number }[]
  /** Mensajes usados en el mes calendario contra el límite del plan */
  usage: { used: number; limit: number }
  plan: { name: string; price: number } | null
  nextPlan: { name: string; price: number; messageLimit: number } | null
  subscription: { status: string; periodEnd: string | null; expired: boolean; paymentLinkUrl: string | null } | null
  recent: { id: string; contact: string; channel: string; status: string; createdAt: string }[]
  assistants: { id: string; name: string; status: string }[]
  knowledgeCount: number
  /** Solicitudes / leads recibidos en los últimos 30 días */
  leadsCount?: number
  /** Conversaciones iniciadas fuera de horario laboral (L-V 8am-6pm) en últimos 30 días */
  afterHoursCount?: number
  /** Conversaciones pendientes de atención humana */
  unattendedCount?: number
  /** Última conversación registrada (ISO) */
  lastActivityAt?: string | null
  /** Hitos reales alcanzados por la organización */
  milestones?: MilestoneItem[]
}

export type OrgHealth = 'expired' | 'upsell' | 'low_usage' | 'trial_ending' | 'ok'

export interface AdminOrgRow {
  id: string
  name: string
  plan: string
  price: number
  status: string // estado de la suscripción
  periodEnd: string | null
  used: number
  limit: number
  pct: number
  health: OrgHealth
}

export interface AdminStats {
  mrr: number
  trialPotential: number
  activeClients: number
  totalClients: number
  trialing: number
  collectedThisMonth: number
  collectedLastMonth: number
  repliesThisMonth: number
  revenueByMonth: { month: string; label: string; amount: number }[]
  days: { date: string; label: string; conversations: number; replies: number }[]
  planMix: { name: string; value: number }[]
  orgs: AdminOrgRow[]
  recentOrgs: { id: string; name: string; status: string; planName: string }[]
}
