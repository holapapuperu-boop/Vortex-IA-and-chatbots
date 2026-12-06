import type { LucideIcon } from 'lucide-react'
import { TrendingDown, TrendingUp } from 'lucide-react'
import { Sparkline } from './charts'

interface Props {
  label: string
  value: string
  icon: LucideIcon
  /** Variación vs. período anterior, en %. null = sin base de comparación. */
  delta?: number | null
  /** Texto que aclara la variación o el valor ("vs. 30 días previos") */
  hint?: string
  spark?: number[]
  colorIndex?: number
}

export function StatCard({ label, value, icon: Icon, delta, hint, spark }: Props) {
  return (
    <div className="flex flex-col rounded-2xl border border-black/[0.07] dark:border-white/[0.07] dark:border-t-white/[0.12] bg-white dark:bg-[#111114] p-6 transition-colors hover:border-rose-500/20">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">{label}</span>
        <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-rose-500/10 text-[#F43F5E]">
          <Icon className="h-3.5 w-3.5" aria-hidden />
        </div>
      </div>
      <p className="font-mono text-3xl font-semibold tracking-tight text-zinc-900 dark:text-white tabular-nums">{value}</p>
      <div className="mt-2 flex min-h-[18px] items-center gap-1.5 text-xs">
        {delta !== undefined && delta !== null && (
          <span className={`inline-flex items-center gap-0.5 font-mono font-medium tabular-nums ${delta >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
            {delta >= 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
            {delta >= 0 ? '+' : ''}
            {delta}%
          </span>
        )}
        {hint && <span className="text-zinc-500 dark:text-zinc-400">{hint}</span>}
      </div>
      {spark && spark.length > 1 && (
        <div className="mt-3">
          <Sparkline values={spark} color="#F43F5E" />
        </div>
      )}
    </div>
  )
}

/** Contenedor estándar de un gráfico con título. */
export function ChartCard({
  title,
  subtitle,
  children,
  className = '',
}: {
  title: string
  subtitle?: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <section className={`rounded-2xl border border-black/[0.07] dark:border-white/[0.07] dark:border-t-white/[0.12] bg-white dark:bg-[#111114] p-6 ${className}`}>
      <div className="mb-4">
        <h2 className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-white">{title}</h2>
        {subtitle && <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">{subtitle}</p>}
      </div>
      {children}
    </section>
  )
}

export function UsageMeter({ used, limit }: { used: number; limit: number }) {
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0
  const tone = pct >= 100 ? 'bg-red-500' : pct >= 80 ? 'bg-amber-500' : 'bg-[#F43F5E]'
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between text-xs">
        <span className="font-mono font-semibold text-zinc-900 dark:text-white tabular-nums">
          {used.toLocaleString('es-SV')}{' '}
          <span className="font-sans font-normal text-zinc-500 dark:text-zinc-400">
            de {limit.toLocaleString('es-SV')} mensajes
          </span>
        </span>
        <span className="font-mono text-zinc-500 dark:text-zinc-400 tabular-nums">{pct}%</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.06]" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className={`h-full rounded-full transition-all ${tone}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}
