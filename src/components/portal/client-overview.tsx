import Link from 'next/link'
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  CalendarCheck,
  CheckCircle2,
  Circle,
  Clock,
  Globe,
  Inbox,
  Instagram,
  MessageCircle,
  Moon,
  TrendingDown,
  TrendingUp,
  Users,
} from 'lucide-react'
import { Sparkline } from '@/components/charts/charts'
import { ChartCard, UsageMeter } from '@/components/charts/stat-card'
import { MotionItem, MotionStagger } from '@/components/motion/motion-primitives'
import { AssistantStatus } from '@/components/portal/overview/assistant-status'
import { EvolutionSection } from '@/components/portal/overview/evolution-section'
import { MonthlyReportTrigger } from '@/components/portal/overview/monthly-report'
import { formatNumber, hoursSaved, pctChange } from '@/lib/analytics/bucket'
import type { ClientStats } from '@/lib/analytics/types'

const CHANNEL_STATUS: Record<string, string> = { open: 'Abierta', closed: 'Cerrada', pending: 'Pendiente' }

function ChannelIcon({ name }: { name: string }) {
  const lower = name.toLowerCase()
  if (lower.includes('whatsapp')) return <MessageCircle className="h-3.5 w-3.5 text-[#E11D48]" />
  if (lower.includes('instagram')) return <Instagram className="h-3.5 w-3.5 text-[#FDA4AF]" />
  return <Globe className="h-3.5 w-3.5 text-zinc-400" />
}

function timeAgo(iso: string): string {
  const mins = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
  if (mins < 60) return `hace ${mins} min`
  const h = Math.round(mins / 60)
  if (h < 24) return `hace ${h} h`
  return `hace ${Math.round(h / 24)} d`
}

/** En la vista demo los enlaces no navegan: es una maqueta con datos de ejemplo. */
function L({ href, demo, className, children }: { href: string; demo?: boolean; className?: string; children: React.ReactNode }) {
  return demo ? <span className={className}>{children}</span> : <Link href={href} className={className}>{children}</Link>
}

export function ClientOverview({ stats, demo = false }: { stats: ClientStats; demo?: boolean }) {
  const { totals, previous, days, usage, plan, nextPlan, subscription } = stats
  const hours = hoursSaved(totals.replies)
  const usagePct = usage.limit > 0 ? Math.round((usage.used / usage.limit) * 100) : 0
  const hasActivity = totals.conversations > 0 || totals.replies > 0
  const channelTotal = stats.channels.reduce((sum, c) => sum + c.value, 0)

  const convDelta = pctChange(totals.conversations, previous.conversations)
  const apptDelta = pctChange(totals.appointments, previous.appointments)

  const steps = [
    { done: stats.assistants.length > 0, text: 'Tu asistente lo configura el equipo de VORTEX', href: '/portal/assistant' },
    { done: stats.knowledgeCount > 0, text: 'Cárgale la información de tu negocio', href: '/portal/knowledge/new' },
    { done: totals.replies > 0, text: 'Pruébalo en el chat de prueba', href: stats.assistants[0] ? `/portal/assistant/${stats.assistants[0].id}` : '/portal/assistant' },
  ]

  return (
    <MotionStagger className="mx-auto max-w-6xl space-y-8">
      {/* Cabecera */}
      <MotionItem>
        <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-white">
                {stats.orgName}
              </h1>
              {plan && (
                <span className="rounded-md border border-black/[0.08] dark:border-white/[0.08] bg-black/[0.03] dark:bg-white/[0.04] px-2 py-0.5 text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                  Plan {plan.name}
                </span>
              )}
            </div>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              Resumen operativo y actividad de tu asistente en los últimos 30 días
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <MonthlyReportTrigger stats={stats} />
          </div>
        </header>
      </MotionItem>

      {/* Estado del asistente */}
      <MotionItem>
        <AssistantStatus stats={stats} demo={demo} />
      </MotionItem>

      {subscription?.expired && (
        <MotionItem>
          <div className="flex items-start gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-400">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-medium">Tu suscripción venció y el asistente está pausado.</p>
              <L href="/portal/subscription" demo={demo} className="mt-1 inline-block text-xs underline underline-offset-2">
                Reactivar servicio
              </L>
            </div>
          </div>
        </MotionItem>
      )}

      {!hasActivity && (
        <MotionItem>
          <section className="rounded-xl border border-black/[0.07] dark:border-white/[0.08] bg-white dark:bg-[#111113] p-6">
            <h2 className="text-base font-semibold tracking-tight text-zinc-900 dark:text-white">
              Pon a trabajar a tu asistente
            </h2>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              Cuando atienda sus primeras conversaciones, aquí verás su impacto operativo.
            </p>
            <ol className="mt-4 space-y-1.5">
              {steps.map((s) => (
                <li key={s.text}>
                  <L href={s.href} demo={demo} className="flex items-center gap-3 rounded-lg p-2 text-sm hover:bg-black/[0.03] dark:hover:bg-white/[0.04] transition-colors">
                    {s.done ? <CheckCircle2 className="h-4 w-4 text-emerald-400" /> : <Circle className="h-4 w-4 text-zinc-500" />}
                    <span className={s.done ? 'text-zinc-500 line-through' : 'font-medium text-zinc-900 dark:text-zinc-100'}>{s.text}</span>
                  </L>
                </li>
              ))}
            </ol>
          </section>
        </MotionItem>
      )}

      {/* Sección: El impacto de VORTEX (con jerarquía visual clara) */}
      <MotionItem>
        <section aria-labelledby="vortex-impact-heading" className="space-y-4">
          <div className="flex items-baseline justify-between">
            <div>
              <h2 id="vortex-impact-heading" className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-white">
                El impacto de VORTEX
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Trabajo operativo realizado en los últimos 30 días
              </p>
            </div>
          </div>

          {/* Métricas protagonistas (2 columnas) */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-black/[0.07] dark:border-white/[0.08] bg-white dark:bg-[#111113] p-6 hover:border-white/[0.14] transition-colors">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  Conversaciones atendidas
                </span>
                <span className="rounded-md bg-black/[0.03] dark:bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
                  Dato comprobado
                </span>
              </div>
              <div className="mt-3 flex items-baseline gap-3">
                <p className="font-mono text-4xl font-semibold tracking-tight text-zinc-900 dark:text-white tabular-nums">
                  {formatNumber(totals.conversations)}
                </p>
                {convDelta !== null && (
                  <span
                    className={`inline-flex items-center gap-0.5 font-mono text-xs font-medium tabular-nums ${
                      convDelta >= 0 ? 'text-emerald-500 dark:text-emerald-400' : 'text-rose-500 dark:text-rose-400'
                    }`}
                  >
                    {convDelta >= 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                    {convDelta >= 0 ? '+' : ''}
                    {convDelta}% vs. 30d previos
                  </span>
                )}
              </div>
              <div className="mt-4">
                <Sparkline values={days.map((d) => d.conversations)} color="#E11D48" />
              </div>
            </div>

            <div className="rounded-xl border border-black/[0.07] dark:border-white/[0.08] bg-white dark:bg-[#111113] p-6 hover:border-white/[0.14] transition-colors">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  Tiempo humano potencialmente liberado
                </span>
                <span className="rounded-md border border-black/[0.06] dark:border-white/[0.08] px-2 py-0.5 text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
                  Estimación
                </span>
              </div>
              <div className="mt-3 flex items-baseline gap-3">
                <p className="font-mono text-4xl font-semibold tracking-tight text-zinc-900 dark:text-white tabular-nums">
                  {formatNumber(hours)} <span className="text-xl font-normal text-zinc-400">horas</span>
                </p>
                <span className="text-xs text-zinc-500 dark:text-zinc-400">
                  en <span className="font-mono font-medium text-zinc-800 dark:text-zinc-200 tabular-nums">{formatNumber(totals.replies)}</span> respuestas
                </span>
              </div>
              <p className="mt-4 flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                <Clock className="h-3.5 w-3.5 text-zinc-400" />
                Calculado sobre un promedio estimado de 2 minutos por respuesta humana.
              </p>
            </div>
          </div>

          {/* Métricas operativas secundarias (4 columnas) */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="rounded-xl border border-black/[0.07] dark:border-white/[0.08] bg-white dark:bg-[#111113] p-4 hover:border-white/[0.14] transition-colors">
              <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
                <span>Clientes únicos</span>
                <Users className="h-3.5 w-3.5 text-zinc-400" />
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-zinc-900 dark:text-white tabular-nums">
                {formatNumber(totals.contacts)}
              </p>
              <p className="mt-1 text-[11px] text-zinc-500">Contactos distintos</p>
            </div>

            <div className="rounded-xl border border-black/[0.07] dark:border-white/[0.08] bg-white dark:bg-[#111113] p-4 hover:border-white/[0.14] transition-colors">
              <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
                <span>Solicitudes recibidas</span>
                <Inbox className="h-3.5 w-3.5 text-zinc-400" />
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-zinc-900 dark:text-white tabular-nums">
                {formatNumber(stats.leadsCount ?? 0)}
              </p>
              <p className="mt-1 text-[11px] text-zinc-500">Oportunidades identificadas</p>
            </div>

            <div className="rounded-xl border border-black/[0.07] dark:border-white/[0.08] bg-white dark:bg-[#111113] p-4 hover:border-white/[0.14] transition-colors">
              <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
                <span>Citas generadas</span>
                <CalendarCheck className="h-3.5 w-3.5 text-zinc-400" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <p className="font-mono text-2xl font-semibold tracking-tight text-zinc-900 dark:text-white tabular-nums">
                  {formatNumber(totals.appointments)}
                </p>
                {apptDelta !== null && (
                  <span className={`font-mono text-[11px] tabular-nums ${apptDelta >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {apptDelta >= 0 ? '+' : ''}
                    {apptDelta}%
                  </span>
                )}
              </div>
              <p className="mt-1 text-[11px] text-zinc-500">Agendadas automáticamente</p>
            </div>

            <div className="rounded-xl border border-black/[0.07] dark:border-white/[0.08] bg-white dark:bg-[#111113] p-4 hover:border-white/[0.14] transition-colors">
              <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
                <span>Fuera de horario</span>
                <Moon className="h-3.5 w-3.5 text-zinc-400" />
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-zinc-900 dark:text-white tabular-nums">
                {formatNumber(stats.afterHoursCount ?? 0)}
              </p>
              <p className="mt-1 text-[11px] text-zinc-500">Noches y fines de semana</p>
            </div>
          </div>
        </section>
      </MotionItem>

      {/* Evolución mensual + Hitos */}
      <MotionItem>
        <EvolutionSection history={stats.history ?? stats.days} milestones={stats.milestones} />
      </MotionItem>

      {/* Canales y Consumo del Plan */}
      <div className="grid gap-5 lg:grid-cols-3">
        <MotionItem className="lg:col-span-2">
          <ChartCard title="Canales de atención" subtitle="Distribución de conversaciones en los últimos 30 días" className="h-full">
            {stats.channels.length > 0 ? (
              <div className="grid gap-3 sm:grid-cols-3">
                {stats.channels.map((ch, idx) => {
                  const pct = channelTotal > 0 ? Math.round((ch.value / channelTotal) * 100) : 0
                  const barColors = ['#E11D48', '#FDA4AF', '#52525B']
                  return (
                    <div
                      key={ch.name}
                      className="rounded-lg border border-black/[0.06] dark:border-white/[0.06] bg-black/[0.02] dark:bg-white/[0.02] p-4"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="flex items-center gap-2 font-medium text-zinc-900 dark:text-zinc-100">
                          <ChannelIcon name={ch.name} />
                          {ch.name}
                        </span>
                        <span className="font-mono text-zinc-500 dark:text-zinc-400 tabular-nums">{pct}%</span>
                      </div>
                      <p className="mt-2 font-mono text-xl font-semibold text-zinc-900 dark:text-white tabular-nums">
                        {formatNumber(ch.value)}
                      </p>
                      <div className="mt-3 h-1 overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.06]">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{ width: `${pct}%`, backgroundColor: barColors[idx % barColors.length] }}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
            ) : (
              <p className="py-10 text-center text-sm text-zinc-500 dark:text-zinc-400">
                Aún no hay conversaciones registradas por canal.
              </p>
            )}
          </ChartCard>
        </MotionItem>

        <MotionItem>
          <ChartCard title="Uso de tu plan" subtitle="Mensajes consumidos este mes" className="h-full">
            <UsageMeter used={usage.used} limit={usage.limit} />
            <p className="mt-4 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
              {usagePct >= 100
                ? 'Llegaste al límite mensual: el asistente no responderá hasta el próximo ciclo.'
                : usagePct >= 70 && nextPlan
                  ? `Buen ritmo de uso. ${nextPlan.name} incluye ${formatNumber(nextPlan.messageLimit)} mensajes/mes.`
                  : 'Tienes capacidad disponible para el resto del mes.'}
            </p>
            {subscription?.periodEnd && !subscription.expired && (
              <p className="mt-4 border-t border-black/[0.06] dark:border-white/[0.06] pt-3 text-xs text-zinc-500 dark:text-zinc-400">
                {subscription.status === 'trialing' ? 'Fin de prueba' : 'Próxima renovación'}:{' '}
                <span className="font-medium text-zinc-900 dark:text-white">
                  {new Date(subscription.periodEnd).toLocaleDateString('es-SV', { day: 'numeric', month: 'long' })}
                </span>
              </p>
            )}
            {nextPlan && usagePct >= 70 && (
              <L href="/portal/subscription" demo={demo} className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-[#E11D48] hover:text-rose-400">
                Ver opciones de plan <ArrowRight className="h-3.5 w-3.5" />
              </L>
            )}
          </ChartCard>
        </MotionItem>
      </div>

      {/* Actividad reciente y Asistentes */}
      <div className="grid gap-5 lg:grid-cols-3">
        <MotionItem className="lg:col-span-2">
          <ChartCard title="Actividad reciente" subtitle="Últimas conversaciones atendidas" className="h-full">
            {stats.recent.length === 0 ? (
              <p className="py-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
                Cuando alguien escriba a tu asistente, la conversación aparecerá aquí.
              </p>
            ) : (
              <ul className="divide-y divide-black/[0.06] dark:divide-white/[0.06]">
                {stats.recent.map((c) => {
                  const rowContent = (
                    <div className="flex items-center gap-3.5 py-3 text-sm">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-black/[0.06] dark:border-white/[0.08] bg-black/[0.03] dark:bg-white/[0.04] font-mono text-xs font-medium text-zinc-700 dark:text-zinc-200">
                        {c.contact.charAt(0).toUpperCase()}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium text-zinc-900 dark:text-white">{c.contact}</span>
                        <span className="text-xs text-zinc-500 dark:text-zinc-400">
                          {c.channel} · {timeAgo(c.createdAt)}
                        </span>
                      </span>
                      <span className="rounded-md border border-black/[0.06] dark:border-white/[0.07] bg-black/[0.02] dark:bg-white/[0.03] px-2 py-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                        {CHANNEL_STATUS[c.status] ?? c.status}
                      </span>
                    </div>
                  )
                  return (
                    <li key={c.id}>
                      {demo ? (
                        rowContent
                      ) : (
                        <Link href={`/portal/conversations/${c.id}`} className="block rounded-lg px-2 -mx-2 hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors">
                          {rowContent}
                        </Link>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </ChartCard>
        </MotionItem>

        <MotionItem>
          <ChartCard title="Tus asistentes" subtitle={`${stats.knowledgeCount} respuestas en conocimiento`} className="h-full">
            {stats.assistants.length === 0 ? (
              <L href="/portal/assistant" demo={demo} className="text-xs font-medium text-[#E11D48] hover:text-rose-400">
                Ver estado de configuración →
              </L>
            ) : (
              <ul className="space-y-2">
                {stats.assistants.map((a) => (
                  <li key={a.id}>
                    <L
                      href={`/portal/assistant/${a.id}`}
                      demo={demo}
                      className="flex items-center gap-2.5 rounded-lg border border-black/[0.05] dark:border-white/[0.05] bg-black/[0.01] dark:bg-white/[0.02] p-2.5 text-sm hover:border-white/[0.12] transition-colors"
                    >
                      <Bot className="h-4 w-4 text-[#E11D48]" />
                      <span className="flex-1 truncate font-medium text-zinc-900 dark:text-zinc-100">{a.name}</span>
                      <span
                        className={`h-2 w-2 rounded-full ${a.status === 'active' ? 'bg-emerald-400' : 'bg-zinc-500'}`}
                        title={a.status === 'active' ? 'Activo' : 'Inactivo'}
                      />
                    </L>
                  </li>
                ))}
              </ul>
            )}
          </ChartCard>
        </MotionItem>
      </div>
    </MotionStagger>
  )
}
