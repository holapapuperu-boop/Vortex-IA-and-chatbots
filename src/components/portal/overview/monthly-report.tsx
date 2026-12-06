'use client'

import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, Download, FileText, Share2, X } from 'lucide-react'
import { formatNumber, hoursSaved, pctChange } from '@/lib/analytics/bucket'
import type { ClientStats } from '@/lib/analytics/types'

export function MonthlyReportTrigger({ stats }: { stats: ClientStats }) {
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)

  const { totals, previous, days } = stats
  const hours = hoursSaved(totals.replies)
  const convDelta = pctChange(totals.conversations, previous.conversations)
  const apptDelta = pctChange(totals.appointments, previous.appointments)

  const peakDay = days.reduce(
    (best, d) => (d.conversations + d.replies > best.conversations + best.replies ? d : best),
    days[0] ?? { date: '', label: '—', conversations: 0, replies: 0, appointments: 0 }
  )

  const periodLabel = new Date().toLocaleDateString('es-SV', { month: 'long', year: 'numeric' })

  async function handleShare() {
    const summary = [
      `Informe mensual VORTEX — ${stats.orgName} (${periodLabel})`,
      `• Conversaciones atendidas: ${formatNumber(totals.conversations)}`,
      `• Clientes únicos: ${formatNumber(totals.contacts)}`,
      `• Solicitudes recibidas: ${formatNumber(stats.leadsCount ?? 0)}`,
      `• Citas generadas: ${formatNumber(totals.appointments)}`,
      `• Tiempo potencialmente liberado (est.): ${formatNumber(hours)} h`,
      `• Día de mayor actividad: ${peakDay.label} (${formatNumber(peakDay.conversations)} conv.)`,
    ].join('\n')

    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ title: `Informe mensual — ${stats.orgName}`, text: summary })
        return
      } catch {
        // Fallback a copiar al portapapeles
      }
    }

    await navigator.clipboard.writeText(summary)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="no-print inline-flex items-center gap-2 rounded-lg border border-black/[0.08] dark:border-white/[0.1] bg-white dark:bg-[#111113] px-3.5 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:border-rose-500/40 hover:text-zinc-900 dark:hover:text-white transition-colors"
      >
        <FileText className="h-3.5 w-3.5 text-[#E11D48]" />
        Informe mensual
      </button>

      <AnimatePresence>
        {open && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setOpen(false)}
              className="no-print fixed inset-0 bg-black/70 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 w-full max-w-2xl overflow-hidden rounded-2xl border border-black/[0.08] dark:border-white/[0.1] bg-white dark:bg-[#111113] shadow-2xl"
            >
              {/* Header */}
              <div className="flex items-start justify-between border-b border-black/[0.06] dark:border-white/[0.08] px-6 py-5">
                <div>
                  <span className="text-[11px] font-medium uppercase tracking-wider text-[#E11D48]">
                    Informe mensual · {periodLabel}
                  </span>
                  <h2 className="mt-1 text-xl font-semibold tracking-tight text-zinc-900 dark:text-white">
                    {stats.orgName}
                  </h2>
                  <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                    Resumen operativo de los últimos 30 días
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Cerrar informe"
                  className="no-print rounded-lg p-1.5 text-zinc-400 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] hover:text-zinc-900 dark:hover:text-white transition-colors"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Body */}
              <div className="space-y-6 p-6">
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                  <div className="rounded-xl border border-black/[0.06] dark:border-white/[0.06] bg-black/[0.02] dark:bg-white/[0.02] p-4">
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">Conversaciones</p>
                    <p className="mt-1 font-mono text-2xl font-semibold text-zinc-900 dark:text-white tabular-nums">
                      {formatNumber(totals.conversations)}
                    </p>
                    {convDelta !== null && (
                      <p className={`mt-1 font-mono text-[11px] ${convDelta >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {convDelta >= 0 ? '+' : ''}
                        {convDelta}% vs. mes anterior
                      </p>
                    )}
                  </div>

                  <div className="rounded-xl border border-black/[0.06] dark:border-white/[0.06] bg-black/[0.02] dark:bg-white/[0.02] p-4">
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">Clientes únicos</p>
                    <p className="mt-1 font-mono text-2xl font-semibold text-zinc-900 dark:text-white tabular-nums">
                      {formatNumber(totals.contacts)}
                    </p>
                    <p className="mt-1 text-[11px] text-zinc-500">Dato comprobado</p>
                  </div>

                  <div className="rounded-xl border border-black/[0.06] dark:border-white/[0.06] bg-black/[0.02] dark:bg-white/[0.02] p-4">
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">Solicitudes</p>
                    <p className="mt-1 font-mono text-2xl font-semibold text-zinc-900 dark:text-white tabular-nums">
                      {formatNumber(stats.leadsCount ?? 0)}
                    </p>
                    <p className="mt-1 text-[11px] text-zinc-500">Oportunidades</p>
                  </div>

                  <div className="rounded-xl border border-black/[0.06] dark:border-white/[0.06] bg-black/[0.02] dark:bg-white/[0.02] p-4">
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">Citas generadas</p>
                    <p className="mt-1 font-mono text-2xl font-semibold text-zinc-900 dark:text-white tabular-nums">
                      {formatNumber(totals.appointments)}
                    </p>
                    {apptDelta !== null && (
                      <p className={`mt-1 font-mono text-[11px] ${apptDelta >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {apptDelta >= 0 ? '+' : ''}
                        {apptDelta}% vs. mes anterior
                      </p>
                    )}
                  </div>

                  <div className="rounded-xl border border-black/[0.06] dark:border-white/[0.06] bg-black/[0.02] dark:bg-white/[0.02] p-4">
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">Tiempo liberado</p>
                    <p className="mt-1 font-mono text-2xl font-semibold text-zinc-900 dark:text-white tabular-nums">
                      {formatNumber(hours)} h
                    </p>
                    <p className="mt-1 text-[11px] text-zinc-500">Estimación (~2 min/resp.)</p>
                  </div>

                  <div className="rounded-xl border border-black/[0.06] dark:border-white/[0.06] bg-black/[0.02] dark:bg-white/[0.02] p-4">
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">Día de mayor actividad</p>
                    <p className="mt-1 font-mono text-lg font-semibold text-zinc-900 dark:text-white">
                      {peakDay.conversations > 0 ? peakDay.label : '—'}
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-zinc-500 tabular-nums">
                      {peakDay.conversations > 0 ? `${formatNumber(peakDay.conversations)} conversaciones` : 'Sin actividad'}
                    </p>
                  </div>
                </div>

                {/* Footer actions */}
                <div className="no-print flex flex-wrap items-center justify-end gap-2.5 border-t border-black/[0.06] dark:border-white/[0.08] pt-4">
                  <button
                    type="button"
                    onClick={handleShare}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-black/[0.08] dark:border-white/[0.1] px-3.5 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-black/[0.04] dark:hover:bg-white/[0.05] transition-colors"
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Share2 className="h-3.5 w-3.5" />}
                    {copied ? 'Resumen copiado' : 'Compartir'}
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#E11D48] hover:bg-[#BE123C] px-4 py-2 text-xs font-medium text-white transition-colors"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Descargar PDF
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  )
}
