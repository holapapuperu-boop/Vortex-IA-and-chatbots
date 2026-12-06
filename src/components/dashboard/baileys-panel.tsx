'use client'

import { useActionState, useEffect, useState } from 'react'
import { CheckCircle, Loader2, LogOut, QrCode, RefreshCw } from 'lucide-react'
import type { ActionResult } from '@/lib/auth/actions'
import { connectBaileysAction, logoutBaileysAction, restartBaileysAction, saveHoursAction } from '@/lib/dashboard/channel-actions'
import { describeWaState } from '@/lib/channels/wa-status'

const initial: ActionResult = { success: false, error: '' }
const input = 'mt-1 px-2.5 py-1.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--surface-raised))] text-sm'
const btn = 'px-3 py-1.5 rounded-lg text-xs font-medium disabled:opacity-50 flex items-center gap-1.5'
const TONE: Record<string, string> = {
  ok: 'bg-green-500/10 text-green-400',
  wait: 'bg-blue-500/10 text-blue-400',
  warn: 'bg-yellow-500/10 text-yellow-300',
  bad: 'bg-red-500/10 text-red-400',
}

export interface BaileysInitial {
  state: string | null
  attempts: number
  nextRetryAt: string | null
  lastError: string | null
  displayNumber: string | null
  hasConnection: boolean
  activeFrom: string
  activeUntil: string
  timezone: string
}

interface Live { state: string; qrPng: string | null; user: string | null; attempts: number; nextRetryAt: string | null; lastError: string | null; serverReachable: boolean; serverError: string | null }

/** WhatsApp por QR (Baileys): conectar, ver el QR, estado en vivo, reconectar, desvincular y horario de atención. */
export function BaileysPanel({ organizationId, initialData }: { organizationId: string; initialData: BaileysInitial }) {
  const [live, setLive] = useState<Live | null>(null)
  const [connectState, connect, connecting] = useActionState(connectBaileysAction, initial)
  const [restartState, restart, restarting] = useActionState(restartBaileysAction, initial)
  const [logoutState, logout, loggingOut] = useActionState(logoutBaileysAction, initial)
  const [hoursState, saveHours, savingHours] = useActionState(saveHoursAction, initial)
  const [tick, setTick] = useState(0)

  const state = live?.state ?? initialData.state ?? 'none'
  const view = describeWaState(state, { attempts: live?.attempts ?? initialData.attempts, nextRetryAt: live?.nextRetryAt ?? initialData.nextRetryAt })

  // Consulta el estado (y el QR) cada 3 s mientras algo está en marcha; una vez al cargar y tras cada acción
  useEffect(() => {
    if (!initialData.hasConnection && !connectState.success) return
    let stop = false
    const load = async () => {
      try {
        const res = await fetch(`/dashboard/clients/${organizationId}/whatsapp/qr`, { cache: 'no-store' })
        if (res.ok && !stop) setLive((await res.json()) as Live)
      } catch { /* sin red: se reintenta en el siguiente ciclo */ }
    }
    void load()
    const timer = setInterval(() => { if (describeWaState(live?.state ?? state).live || tick < 2) void load() }, 3000)
    return () => { stop = true; clearInterval(timer) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [organizationId, initialData.hasConnection, connectState.success, restartState.success, logoutState.success, tick, view.live])

  useEffect(() => { setTick((t) => t + 1) }, [connectState, restartState, logoutState])

  const error = live?.lastError ?? initialData.lastError
  const number = live?.user ?? initialData.displayNumber
  const canConnect = !initialData.hasConnection || ['none', 'disconnected', 'qr_expired'].includes(state)
  const busy = connecting || restarting || loggingOut

  return (
    <div className="rounded-lg border border-[hsl(var(--border))] p-3 space-y-3 text-xs">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <p className="font-medium">WhatsApp por QR (Baileys){number ? <span className="font-normal text-[hsl(var(--muted))]"> · {number}</span> : null}</p>
          <span className={`inline-block mt-1 px-2 py-0.5 rounded-full ${TONE[view.tone]}`}>{view.label}</span>
        </div>
        <div className="flex gap-1.5 flex-wrap">
          <form action={connect}>
            <input type="hidden" name="organization_id" value={organizationId} />
            {canConnect && (
              <button disabled={busy} className={`${btn} bg-[hsl(var(--brand))] text-white hover:opacity-90`}>
                {connecting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <QrCode className="w-3.5 h-3.5" />} {initialData.hasConnection ? 'Mostrar QR' : 'Conectar WhatsApp'}
              </button>
            )}
          </form>
          {initialData.hasConnection && state !== 'none' && (
            <form action={restart}>
              <input type="hidden" name="organization_id" value={organizationId} />
              <button disabled={busy} className={`${btn} border border-[hsl(var(--border))] hover:bg-[hsl(var(--surface-raised))]`}>
                {restarting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />} Reconectar
              </button>
            </form>
          )}
          {initialData.hasConnection && (
            <form action={logout} onSubmit={(e) => { if (!confirm('¿Desvincular el WhatsApp de este negocio? Habrá que escanear el QR otra vez.')) e.preventDefault() }}>
              <input type="hidden" name="organization_id" value={organizationId} />
              <button disabled={busy} className={`${btn} border border-red-500/30 text-red-400 hover:bg-red-500/10`}>
                {loggingOut ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <LogOut className="w-3.5 h-3.5" />} Desvincular
              </button>
            </form>
          )}
        </div>
      </div>

      {view.hint && <p className="text-[hsl(var(--muted))]">{view.hint}</p>}

      {state === 'qr' && live?.qrPng && (
        <div className="flex flex-col items-center gap-2 py-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={live.qrPng} alt="Código QR para vincular WhatsApp" width={256} height={256} className="rounded-lg bg-white p-2" />
          <p className="text-[hsl(var(--muted))]">El código se renueva solo. No lo compartas: quien lo escanee controla el WhatsApp del negocio.</p>
        </div>
      )}

      {live && !live.serverReachable && <p className="p-2 rounded-lg bg-yellow-500/10 border border-yellow-500/20 text-yellow-300">{live.serverError}</p>}
      {error && state !== 'connected' && <p className="p-2 rounded-lg bg-red-500/10 border border-red-500/20 text-red-300">{error}</p>}
      {error && state === 'connected' && <p className="p-2 rounded-lg bg-red-500/10 border border-red-500/20 text-red-300">Último error al enviar: {error}</p>}
      {[connectState, restartState, logoutState].map((s, i) => !s.success && s.error ? <p key={i} className="text-red-400">{s.error}</p> : null)}

      {initialData.hasConnection && (
        <form action={saveHours} className="border-t border-[hsl(var(--border))] pt-3 space-y-2">
          <input type="hidden" name="organization_id" value={organizationId} />
          <p className="font-medium">Horario de atención del asistente</p>
          <p className="text-[hsl(var(--muted))]">Fuera de este horario los mensajes se guardan para que una persona los vea, pero el asistente no contesta. Si inicio y fin son iguales, atiende las 24 horas.</p>
          <div className="flex gap-2 flex-wrap items-end">
            <label>Desde<input type="time" name="active_from" defaultValue={initialData.activeFrom.slice(0, 5)} required className={`${input} block`} /></label>
            <label>Hasta<input type="time" name="active_until" defaultValue={initialData.activeUntil.slice(0, 5)} required className={`${input} block`} /></label>
            <label>Zona horaria<input name="timezone" defaultValue={initialData.timezone} required maxLength={60} className={`${input} block`} /></label>
            <button disabled={savingHours} className={`${btn} border border-[hsl(var(--border))] hover:bg-[hsl(var(--surface-raised))]`}>{savingHours ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Guardar horario'}</button>
          </div>
          {!savingHours && hoursState.success && <p className="text-green-400 flex items-center gap-1"><CheckCircle className="w-3.5 h-3.5" /> Horario guardado.</p>}
          {!savingHours && !hoursState.success && hoursState.error && <p className="text-red-400">{hoursState.error}</p>}
        </form>
      )}
    </div>
  )
}
