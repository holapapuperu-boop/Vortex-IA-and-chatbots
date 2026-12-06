import Link from 'next/link'
import { Building2, DollarSign, MessageSquare, Plus, Wallet } from 'lucide-react'
import { BarsChart, DonutChart, TrendChart } from '@/components/charts/charts'
import { ChartCard, StatCard } from '@/components/charts/stat-card'
import { MotionItem, MotionStagger } from '@/components/motion/motion-primitives'
import { formatNumber, pctChange } from '@/lib/analytics/bucket'
import type { AdminOrgRow, AdminStats, OrgHealth } from '@/lib/analytics/types'
import { formatUSD } from '@/lib/plans'

const ORDER: OrgHealth[] = ['expired', 'trial_ending', 'upsell', 'low_usage']

const HEALTH: Record<Exclude<OrgHealth, 'ok'>, { badge: string; tone: string; text: (o: AdminOrgRow) => string; action: string }> = {
  expired: {
    badge: 'Pago pendiente',
    tone: 'bg-rose-500/15 text-rose-400 border border-rose-500/20',
    text: (o) => `${o.name} tiene la suscripción vencida y su asistente está pausado.`,
    action: 'Registrar pago',
  },
  trial_ending: {
    badge: 'Prueba por terminar',
    tone: 'bg-amber-500/10 text-amber-400 border border-amber-500/20',
    text: (o) => `La prueba de ${o.name} termina pronto. Es buen momento para cerrar el plan ${o.plan}.`,
    action: 'Ver cobro',
  },
  upsell: {
    badge: 'Puede subir de plan',
    tone: 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20',
    text: (o) => `${o.name} ya usa el ${o.pct}% de su plan ${o.plan}. Ofrécele el siguiente nivel.`,
    action: 'Ver cliente',
  },
  low_usage: {
    badge: 'Poco uso',
    tone: 'bg-zinc-500/10 text-zinc-300 border border-white/10',
    text: (o) => `${o.name} casi no usa su asistente (${o.pct}%). Contáctalo antes de que cancele.`,
    action: 'Ver cliente',
  },
}

const EMPTY_BAR_HEIGHTS = ['32%', '54%', '40%', '72%', '58%', '86%']

function L({ href, demo, className, children }: { href: string; demo?: boolean; className?: string; children: React.ReactNode }) {
  return demo ? <span className={className}>{children}</span> : <Link href={href} className={className}>{children}</Link>
}

export function AdminOverview({ stats, demo = false }: { stats: AdminStats; demo?: boolean }) {
  const attention = stats.orgs
    .filter((o) => o.health !== 'ok')
    .sort((a, b) => ORDER.indexOf(a.health) - ORDER.indexOf(b.health))
  const hasRevenue = stats.revenueByMonth.some((m) => m.amount > 0)
  const hasActivity = stats.days.some((d) => d.conversations > 0 || d.replies > 0)
  const monthly = stats.days.reduce((t, d) => t + d.replies, 0)

  return (
    <MotionStagger className="space-y-6">
      <MotionItem>
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-white">Panel de control</h1>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">Cómo va el negocio de VORTEX</p>
          </div>
          <L
            href="/dashboard/clients/new"
            demo={demo}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#F43F5E] hover:bg-[#E11D48] px-4 py-2.5 text-sm font-medium text-white shadow-[0_0_20px_rgba(244,63,94,0.25)] transition-all hover:scale-[1.02] active:scale-[0.98]"
          >
            <Plus className="h-4 w-4" /> Nuevo cliente
          </L>
        </header>
      </MotionItem>

      <MotionStagger className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <MotionItem>
          <StatCard
            label="Ingreso mensual recurrente"
            value={formatUSD(stats.mrr)}
            icon={DollarSign}
            hint={stats.trialPotential > 0 ? `+${formatUSD(stats.trialPotential)} en pruebas` : 'planes activos al día'}
            colorIndex={0}
          />
        </MotionItem>
        <MotionItem>
          <StatCard
            label="Cobrado este mes"
            value={formatUSD(stats.collectedThisMonth)}
            icon={Wallet}
            delta={pctChange(stats.collectedThisMonth, stats.collectedLastMonth)}
            hint="vs. mes anterior"
            spark={stats.revenueByMonth.map((m) => m.amount)}
            colorIndex={1}
          />
        </MotionItem>
        <MotionItem>
          <StatCard
            label="Clientes activos"
            value={String(stats.activeClients)}
            icon={Building2}
            hint={`${stats.trialing} en prueba · ${stats.totalClients} en total`}
            colorIndex={2}
          />
        </MotionItem>
        <MotionItem>
          <StatCard
            label="Respuestas de IA"
            value={formatNumber(monthly)}
            icon={MessageSquare}
            hint="últimos 30 días"
            spark={stats.days.map((d) => d.replies)}
            colorIndex={3}
          />
        </MotionItem>
      </MotionStagger>

      <div className="grid gap-5 lg:grid-cols-3">
        <MotionItem className="lg:col-span-2">
          <ChartCard title="Cobros por mes" subtitle="Últimos 6 meses, en USD" className="h-full">
            {hasRevenue ? (
              <BarsChart data={stats.revenueByMonth} dataKey="amount" name="Cobrado" valueFormat="usd" color="#F43F5E" />
            ) : (
              <div className="relative flex h-[220px] items-center justify-center overflow-hidden rounded-xl">
                {/* 6 barras de fondo escalonadas simulando una gráfica en espera */}
                <div className="pointer-events-none absolute inset-x-6 bottom-4 top-6 flex items-end justify-between gap-4">
                  {EMPTY_BAR_HEIGHTS.map((h, idx) => (
                    <div
                      key={idx}
                      className="flex-1 rounded-t-lg bg-black/[0.04] dark:bg-white/[0.03]"
                      style={{ height: h }}
                    />
                  ))}
                </div>
                <div className="relative z-10 max-w-xs text-center">
                  <p className="text-sm text-zinc-500 dark:text-zinc-400">
                    Los cobros aparecerán aquí cuando registres el primer pago.
                  </p>
                  <L
                    href="/dashboard/billing"
                    demo={demo}
                    className="mt-2 inline-block text-xs font-medium text-rose-500 dark:text-rose-400 hover:text-rose-300 transition-colors"
                  >
                    Registrar primer pago →
                  </L>
                </div>
              </div>
            )}
          </ChartCard>
        </MotionItem>
        <MotionItem>
          <ChartCard title="Clientes por plan" className="h-full">
            {stats.planMix.length > 0 ? (
              <DonutChart data={stats.planMix} centerValue={String(stats.activeClients + stats.trialing)} centerLabel="clientes" />
            ) : (
              <p className="py-16 text-center text-sm text-zinc-500 dark:text-zinc-400">Aún no hay clientes con plan.</p>
            )}
          </ChartCard>
        </MotionItem>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <MotionItem className="lg:col-span-2">
          <ChartCard title="Actividad de la plataforma" subtitle="Conversaciones y respuestas de IA de todos los clientes" className="h-full">
            {hasActivity ? (
              <TrendChart
                data={stats.days.map((d) => ({ label: d.label, conversations: d.conversations, replies: d.replies }))}
                series={[
                  { key: 'conversations', label: 'Conversaciones', color: '#FDA4AF' },
                  { key: 'replies', label: 'Respuestas de IA', color: '#F43F5E' },
                ]}
                height={320}
              />
            ) : (
              <p className="py-16 text-center text-sm text-zinc-500 dark:text-zinc-400">Todavía no hay actividad. Se llena cuando los asistentes de tus clientes empiecen a responder.</p>
            )}
          </ChartCard>
        </MotionItem>

        <MotionItem>
          <ChartCard title="Requieren atención" subtitle={attention.length ? `${attention.length} clientes` : undefined} className="h-full">
            {attention.length === 0 ? (
              <p className="py-10 text-center text-sm text-zinc-500 dark:text-zinc-400">Todo en orden: nadie necesita seguimiento ahora.</p>
            ) : (
              <ul className="space-y-3.5">
                {attention.slice(0, 4).map((o) => {
                  const h = HEALTH[o.health as Exclude<OrgHealth, 'ok'>]
                  return (
                    <li key={o.id} className="rounded-xl border border-black/[0.05] dark:border-white/[0.05] bg-black/[0.02] dark:bg-white/[0.02] p-3 text-sm">
                      <span className={`mb-1.5 inline-block rounded-full px-2.5 py-0.5 text-[11px] font-medium ${h.tone}`}>{h.badge}</span>
                      <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">{h.text(o)}</p>
                      <L
                        href={o.health === 'expired' || o.health === 'trial_ending' ? '/dashboard/billing' : `/dashboard/clients/${o.id}`}
                        demo={demo}
                        className="mt-2 inline-block text-xs font-medium text-[#F43F5E] hover:text-rose-300 transition-colors"
                      >
                        {h.action} →
                      </L>
                    </li>
                  )
                })}
              </ul>
            )}
          </ChartCard>
        </MotionItem>
      </div>

      <MotionItem>
        <ChartCard title="Uso por cliente este mes" subtitle="Mensajes usados frente al límite de su plan">
          {stats.orgs.length === 0 ? (
            <p className="py-6 text-center text-sm text-zinc-500 dark:text-zinc-400">
              Aún no hay clientes.{' '}
              <L href="/dashboard/clients/new" demo={demo} className="font-medium text-[#F43F5E] hover:text-rose-300">Crea el primero</L>
            </p>
          ) : (
            <ul className="divide-y divide-black/[0.06] dark:divide-white/[0.06]">
              {[...stats.orgs].sort((a, b) => b.pct - a.pct).slice(0, 8).map((o) => (
                <li key={o.id} className="grid grid-cols-[1fr_auto] items-center gap-x-5 gap-y-2 py-3 text-sm sm:grid-cols-[minmax(0,1.4fr)_minmax(0,2fr)_7.5rem]">
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-zinc-900 dark:text-white">{o.name}</span>
                    <span className="text-xs text-zinc-500 dark:text-zinc-400">
                      {o.plan}
                      {o.price ? <span className="font-mono tabular-nums"> · {formatUSD(o.price)}/mes</span> : ''}
                    </span>
                  </span>
                  <span className="order-3 col-span-2 sm:order-none sm:col-span-1">
                    <span className="block h-1.5 overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.06]">
                      <span
                        className={`block h-full rounded-full transition-all ${o.pct >= 100 ? 'bg-red-500' : o.pct >= 80 ? 'bg-amber-500' : 'bg-[#F43F5E]'}`}
                        style={{ width: `${Math.min(100, o.pct)}%` }}
                      />
                    </span>
                  </span>
                  <span className="text-right font-mono text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                    {formatNumber(o.used)} / {formatNumber(o.limit)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </ChartCard>
      </MotionItem>
    </MotionStagger>
  )
}
