import Link from 'next/link'
import { AlertCircle, ArrowUpRight, CheckCircle2, Clock, Radio } from 'lucide-react'
import type { ClientStats } from '@/lib/analytics/types'

function formatRelative(iso: string | null | undefined): string {
  if (!iso) return 'Sin actividad registrada'
  const mins = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
  if (mins < 60) return `Hace ${mins} min`
  const h = Math.round(mins / 60)
  if (h < 24) return `Hace ${h} h`
  return `Hace ${Math.round(h / 24)} d`
}

export function AssistantStatus({ stats, demo = false }: { stats: ClientStats; demo?: boolean }) {
  const activeAssistants = stats.assistants.filter((a) => a.status === 'active')
  const isExpired = Boolean(stats.subscription?.expired)
  const hasAssistants = stats.assistants.length > 0
  const isActive = !isExpired && activeAssistants.length > 0

  const alerts: { text: string; href: string; action: string }[] = []
  if (isExpired) {
    alerts.push({ text: 'Suscripción vencida: asistente pausado', href: '/portal/subscription', action: 'Reactivar' })
  } else if (!hasAssistants) {
    alerts.push({ text: 'Asistente pendiente de configuración', href: '/portal/assistant', action: 'Revisar' })
  } else if (stats.knowledgeCount === 0) {
    alerts.push({ text: 'Base de conocimiento vacía', href: '/portal/knowledge/new', action: 'Cargar datos' })
  }
  if ((stats.unattendedCount ?? 0) > 0) {
    alerts.push({
      text: `${stats.unattendedCount} conversación${stats.unattendedCount === 1 ? '' : 'es'} requiere${stats.unattendedCount === 1 ? '' : 'n'} atención`,
      href: '/portal/conversations',
      action: 'Atender',
    })
  }

  return (
    <section
      aria-label="Estado del asistente"
      className="no-print rounded-xl border border-black/[0.07] dark:border-white/[0.08] bg-white dark:bg-[#111113] px-5 py-4"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          {/* Estado */}
          <div className="flex items-center gap-2.5">
            <span
              className={`h-2 w-2 rounded-full ${
                isActive
                  ? 'bg-emerald-400'
                  : isExpired
                    ? 'bg-rose-400'
                    : 'bg-zinc-500'
              }`}
            />
            <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
              {isActive ? 'Asistente activo' : isExpired ? 'Asistente en pausa' : 'Asistente inactivo'}
            </span>
          </div>

          <span className="hidden h-3.5 w-px bg-black/[0.08] dark:bg-white/[0.08] sm:inline-block" />

          {/* Disponibilidad */}
          <div className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
            <Radio className="h-3.5 w-3.5 text-zinc-400" />
            <span>Disponibilidad:</span>
            <span className="font-mono font-medium text-zinc-800 dark:text-zinc-200">
              {isActive ? '24/7' : 'Pausado'}
            </span>
          </div>

          {/* Última actividad */}
          <div className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
            <Clock className="h-3.5 w-3.5 text-zinc-400" />
            <span>Última actividad:</span>
            <span className="font-medium text-zinc-800 dark:text-zinc-200">
              {formatRelative(stats.lastActivityAt)}
            </span>
          </div>
        </div>

        {/* Estado operativo / Alertas */}
        <div className="flex flex-wrap items-center gap-2">
          {alerts.length === 0 ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Operando con normalidad
            </span>
          ) : (
            alerts.map((a) =>
              demo ? (
                <span
                  key={a.text}
                  className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/25 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-500 dark:text-amber-400"
                >
                  <AlertCircle className="h-3.5 w-3.5" />
                  {a.text}
                </span>
              ) : (
                <Link
                  key={a.text}
                  href={a.href}
                  className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/25 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-500 dark:text-amber-400 hover:bg-amber-500/15 transition-colors"
                >
                  <AlertCircle className="h-3.5 w-3.5" />
                  {a.text}
                  <ArrowUpRight className="h-3 w-3 opacity-80" />
                </Link>
              )
            )
          )}
        </div>
      </div>
    </section>
  )
}
