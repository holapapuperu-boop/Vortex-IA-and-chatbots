'use client'

import { useMemo, useState } from 'react'
import { Award, CheckCircle2, TrendingDown, TrendingUp } from 'lucide-react'
import { TrendChart } from '@/components/charts/charts'
import { formatNumber, pctChange, sum } from '@/lib/analytics/bucket'
import type { DayPoint, MilestoneItem } from '@/lib/analytics/types'

type RangeKey = '7d' | '30d' | '90d' | 'ytd'

const RANGES: { key: RangeKey; label: string }[] = [
  { key: '7d', label: '7 días' },
  { key: '30d', label: '30 días' },
  { key: '90d', label: '90 días' },
  { key: 'ytd', label: 'Este año' },
]

export function EvolutionSection({
  history,
  milestones = [],
}: {
  history: DayPoint[]
  milestones?: MilestoneItem[]
}) {
  const [range, setRange] = useState<RangeKey>('30d')

  const { current, prevDeltaConvs, prevDeltaReplies, totalConvs, totalReplies, hasActivity } = useMemo(() => {
    const yearPrefix = `${new Date().getFullYear()}-`
    let slice: DayPoint[] = []
    let prevSlice: DayPoint[] = []

    if (range === '7d') {
      slice = history.slice(-7)
      prevSlice = history.slice(-14, -7)
    } else if (range === '30d') {
      slice = history.slice(-30)
      prevSlice = history.slice(-60, -30)
    } else if (range === '90d') {
      slice = history.slice(-90)
      prevSlice = history.slice(-180, -90)
    } else {
      slice = history.filter((d) => d.date.startsWith(yearPrefix))
      if (slice.length === 0) slice = history
      prevSlice = []
    }

    const tc = sum(slice.map((d) => d.conversations))
    const tr = sum(slice.map((d) => d.replies))
    const pc = sum(prevSlice.map((d) => d.conversations))
    const pr = sum(prevSlice.map((d) => d.replies))

    return {
      current: slice,
      totalConvs: tc,
      totalReplies: tr,
      prevDeltaConvs: prevSlice.length > 0 ? pctChange(tc, pc) : null,
      prevDeltaReplies: prevSlice.length > 0 ? pctChange(tr, pr) : null,
      hasActivity: tc > 0 || tr > 0,
    }
  }, [history, range])

  return (
    <section className="rounded-xl border border-black/[0.07] dark:border-white/[0.08] bg-white dark:bg-[#111113] p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-white">
            Evolución de actividad
          </h2>
          <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
            Conversaciones atendidas y respuestas enviadas por el asistente
          </p>
        </div>

        {/* Selector de período */}
        <div
          role="tablist"
          aria-label="Período de evolución"
          className="no-print inline-flex self-start rounded-lg border border-black/[0.07] dark:border-white/[0.08] bg-black/[0.02] dark:bg-[#0A0A0C] p-0.5"
        >
          {RANGES.map((r) => {
            const active = range === r.key
            return (
              <button
                key={r.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setRange(r.key)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-zinc-900 text-white dark:bg-white/[0.1] dark:text-white'
                    : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                }`}
              >
                {r.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* Resumen comparativo del período seleccionado */}
      <div className="mt-5 flex flex-wrap items-center gap-x-8 gap-y-2 border-b border-black/[0.06] dark:border-white/[0.06] pb-4">
        <div className="flex items-baseline gap-2.5">
          <span className="font-mono text-2xl font-semibold tracking-tight text-zinc-900 dark:text-white tabular-nums">
            {formatNumber(totalConvs)}
          </span>
          <span className="text-xs text-zinc-500 dark:text-zinc-400">conversaciones</span>
          {prevDeltaConvs !== null && (
            <span
              className={`inline-flex items-center gap-0.5 font-mono text-xs font-medium tabular-nums ${
                prevDeltaConvs >= 0 ? 'text-emerald-500 dark:text-emerald-400' : 'text-rose-500 dark:text-rose-400'
              }`}
            >
              {prevDeltaConvs >= 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
              {prevDeltaConvs >= 0 ? '+' : ''}
              {prevDeltaConvs}%
            </span>
          )}
        </div>

        <div className="flex items-baseline gap-2.5">
          <span className="font-mono text-2xl font-semibold tracking-tight text-zinc-900 dark:text-white tabular-nums">
            {formatNumber(totalReplies)}
          </span>
          <span className="text-xs text-zinc-500 dark:text-zinc-400">respuestas de IA</span>
          {prevDeltaReplies !== null && (
            <span
              className={`inline-flex items-center gap-0.5 font-mono text-xs font-medium tabular-nums ${
                prevDeltaReplies >= 0 ? 'text-emerald-500 dark:text-emerald-400' : 'text-rose-500 dark:text-rose-400'
              }`}
            >
              {prevDeltaReplies >= 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
              {prevDeltaReplies >= 0 ? '+' : ''}
              {prevDeltaReplies}%
            </span>
          )}
        </div>
      </div>

      {/* Gráfica */}
      <div className="mt-5">
        {hasActivity ? (
          <TrendChart
            data={current.map((d) => ({
              label: d.label,
              conversations: d.conversations,
              replies: d.replies,
            }))}
            series={[
              { key: 'replies', label: 'Respuestas de IA', color: '#E11D48' },
              { key: 'conversations', label: 'Conversaciones', color: '#FDA4AF' },
            ]}
            height={260}
          />
        ) : (
          <div className="flex h-[220px] items-center justify-center rounded-lg border border-dashed border-black/[0.08] dark:border-white/[0.08]">
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              Aún no hay actividad registrada en este período.
            </p>
          </div>
        )}
      </div>

      {/* Hitos reales alcanzados */}
      {milestones.length > 0 && (
        <div className="mt-5 border-t border-black/[0.06] dark:border-white/[0.06] pt-4">
          <div className="mb-2.5 flex items-center gap-1.5 text-xs font-medium text-zinc-500 dark:text-zinc-400">
            <Award className="h-3.5 w-3.5 text-emerald-400" />
            <span>Hitos alcanzados</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {milestones.map((m) => (
              <span
                key={m.id}
                title={m.detail}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/20 bg-emerald-500/[0.07] px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300"
              >
                <CheckCircle2 className="h-3 w-3 text-emerald-500 dark:text-emerald-400" />
                {m.label}
              </span>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}
