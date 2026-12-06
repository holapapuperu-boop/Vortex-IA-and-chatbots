'use client'

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'

export const CHART_COLORS = [
  '#F43F5E', // Rose 500
  '#FDA4AF', // Rose 300
  '#BE123C', // Rose 700
  '#52525B', // Zinc 600
  '#3F3F46', // Zinc 700
]

const PLAN_COLOR_MAP: Record<string, string> = {
  Empresa: '#F43F5E',
  Profesional: '#FDA4AF',
  Básico: '#3F3F46',
}

const axisStyle = { fontSize: 11, fill: '#71717A', fontFamily: 'var(--font-geist-mono)' }

interface SeriesDef {
  key: string
  label: string
  color?: string
}

function ChartTooltip({
  active,
  payload,
  label,
  format,
}: {
  active?: boolean
  payload?: Array<{ name?: string; value?: number; color?: string }>
  label?: string
  format?: (n: number) => string
}) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-xl border border-black/[0.08] dark:border-white/[0.1] bg-white/95 dark:bg-[#111114]/95 backdrop-blur-md px-3 py-2 text-xs shadow-xl">
      {label && <p className="mb-1 font-medium text-zinc-900 dark:text-zinc-100">{label}</p>}
      {payload.map((p) => (
        <p key={p.name} className="flex items-center gap-2 text-zinc-500 dark:text-zinc-400">
          <span className="h-2 w-2 rounded-full" style={{ background: p.color }} />
          {p.name}:{' '}
          <span className="font-mono font-semibold text-zinc-900 dark:text-white tabular-nums">
            {format ? format(p.value ?? 0) : p.value}
          </span>
        </p>
      ))}
    </div>
  )
}

/** Área suavizada con una o más series. */
export function TrendChart({
  data,
  xKey = 'label',
  series,
  height = 240,
}: {
  data: Record<string, string | number>[]
  xKey?: string
  series: SeriesDef[]
  height?: number
}) {
  return (
    <div style={{ height }} role="img" aria-label={`Gráfico de tendencia: ${series.map((s) => s.label).join(', ')}`}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 4, left: -6, bottom: 0 }}>
          <defs>
            {series.map((s, i) => {
              const c = s.color ?? CHART_COLORS[i % CHART_COLORS.length]
              return (
                <linearGradient key={s.key} id={`fill-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={c} stopOpacity={0.25} />
                  <stop offset="100%" stopColor={c} stopOpacity={0} />
                </linearGradient>
              )
            })}
          </defs>
          <CartesianGrid vertical={false} stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
          <XAxis dataKey={xKey} tick={axisStyle} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={28} />
          <YAxis tick={axisStyle} tickLine={false} axisLine={false} allowDecimals={false} width={40} />
          <Tooltip content={<ChartTooltip />} cursor={{ stroke: 'rgba(255,255,255,0.12)' }} />
          {series.map((s, i) => {
            const c = s.color ?? CHART_COLORS[i % CHART_COLORS.length]
            return (
              <Area
                key={s.key}
                type="monotone"
                dataKey={s.key}
                name={s.label}
                stroke={c}
                strokeWidth={2}
                fill={`url(#fill-${s.key})`}
                dot={false}
                activeDot={{ r: 4, fill: c, stroke: '#111114', strokeWidth: 2 }}
              />
            )
          })}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}

/** Barras verticales (una o más series). */
export function BarsChart({
  data,
  xKey = 'label',
  dataKey,
  name,
  series,
  color = '#F43F5E',
  height = 220,
  valueFormat = 'number',
}: {
  data: Record<string, string | number>[]
  xKey?: string
  dataKey?: string
  name?: string
  series?: SeriesDef[]
  color?: string
  height?: number
  valueFormat?: 'number' | 'usd'
}) {
  // Las funciones no pueden cruzar de servidor a cliente: se elige el formato por nombre.
  const format = valueFormat === 'usd' ? (n: number) => `$${n.toLocaleString('es-SV')}` : undefined
  const activeSeries: SeriesDef[] = series ?? (dataKey ? [{ key: dataKey, label: name ?? dataKey, color }] : [])
  return (
    <div style={{ height }} role="img" aria-label={`Gráfico de barras: ${activeSeries.map((s) => s.label).join(', ')}`}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 4, left: valueFormat === 'usd' ? 8 : -18, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
          <XAxis dataKey={xKey} tick={axisStyle} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={24} />
          <YAxis tick={axisStyle} tickLine={false} axisLine={false} allowDecimals={false} width={valueFormat === 'usd' ? 56 : 44} tickFormatter={format} />
          <Tooltip content={<ChartTooltip format={format} />} cursor={{ fill: 'rgba(255,255,255,0.04)' }} />
          {activeSeries.map((s, i) => (
            <Bar
              key={s.key}
              dataKey={s.key}
              name={s.label}
              fill={s.color ?? CHART_COLORS[i % CHART_COLORS.length]}
              radius={[6, 6, 0, 0]}
              maxBarSize={24}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

/** Dona con leyenda; el total va al centro. */
export function DonutChart({
  data,
  centerValue,
  centerLabel,
  height = 180,
  colorMap = PLAN_COLOR_MAP,
}: {
  data: { name: string; value: number }[]
  centerValue?: string
  centerLabel?: string
  height?: number
  colorMap?: Record<string, string>
}) {
  const total = data.reduce((t, d) => t + d.value, 0)
  const getColor = (name: string, index: number) => colorMap[name] ?? CHART_COLORS[index % CHART_COLORS.length]

  return (
    <div>
      <div className="relative" style={{ height }} role="img" aria-label={`Distribución: ${data.map((d) => `${d.name} ${d.value}`).join(', ')}`}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="name" innerRadius="64%" outerRadius="92%" paddingAngle={data.length > 1 ? 3 : 0} stroke="none">
              {data.map((d, i) => (
                <Cell key={d.name} fill={getColor(d.name, i)} />
              ))}
            </Pie>
            <Tooltip content={<ChartTooltip />} />
          </PieChart>
        </ResponsiveContainer>
        {centerValue && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-mono text-2xl font-semibold text-zinc-900 dark:text-white tabular-nums tracking-tight">{centerValue}</span>
            {centerLabel && <span className="text-[11px] text-zinc-500 dark:text-zinc-400">{centerLabel}</span>}
          </div>
        )}
      </div>
      <ul className="mt-4 space-y-2">
        {data.map((d, i) => (
          <li key={d.name} className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-2 text-zinc-700 dark:text-zinc-300">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: getColor(d.name, i) }} />
              {d.name}
            </span>
            <span className="font-mono text-zinc-500 dark:text-zinc-400 tabular-nums">
              {d.value.toLocaleString('es-SV')} · {total ? Math.round((d.value / total) * 100) : 0}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Mini gráfico de tendencia para las tarjetas de métricas. */
export function Sparkline({ values, color = '#F43F5E' }: { values: number[]; color?: string }) {
  const data = values.map((v, i) => ({ i, v }))
  const id = `spark-${color.replace(/[^a-z0-9]/gi, '')}`
  return (
    <div className="h-10 w-full" aria-hidden>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.25} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <Area type="monotone" dataKey="v" stroke={color} strokeWidth={1.75} fill={`url(#${id})`} dot={false} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}
