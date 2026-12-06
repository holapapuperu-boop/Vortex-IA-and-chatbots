'use client'

import { useActionState } from 'react'
import { CalendarClock, CheckCircle, Loader2 } from 'lucide-react'
import { saveBookingSettingsAction } from '@/lib/dashboard/booking-actions'
import { DEFAULT_BOOKING, WEEKDAYS, WEEKDAY_LABEL, type BookingSettings } from '@/lib/booking/settings'
import type { ActionResult } from '@/lib/auth/actions'

const initial: ActionResult = { success: false, error: '' }
const input = 'w-full mt-1 px-2.5 py-1.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--surface-raised))] text-sm'

/** Tarjeta de la página de un cliente: horario y reglas de las citas que agenda el asistente. */
export function BookingCard({ organizationId, settings, planIncludesBooking, missingMigration }: {
  organizationId: string
  /** Lo guardado (null = nunca configurado) */
  settings: BookingSettings | null
  planIncludesBooking: boolean
  missingMigration: boolean
}) {
  const [state, action, pending] = useActionState(saveBookingSettingsAction, initial)
  const s = settings ?? DEFAULT_BOOKING

  return (
    <div className="bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl p-4 space-y-3">
      <div className="flex items-center gap-2">
        <CalendarClock className="w-4 h-4 text-[hsl(var(--brand))]" />
        <h2 className="font-semibold text-sm">Citas del asistente</h2>
      </div>
      <p className="text-xs text-[hsl(var(--muted))]">
        El asistente puede agendar citas dentro de este horario, sin dobles reservas. Cada cita nueva le llega al negocio por correo.
      </p>
      {missingMigration && (
        <p className="text-xs p-2 rounded-lg bg-yellow-500/10 border border-yellow-500/20 text-yellow-300">Aplica la migración <code>019_booking.sql</code> en Supabase para usar las citas.</p>
      )}
      {!planIncludesBooking && (
        <p className="text-xs p-2 rounded-lg bg-yellow-500/10 border border-yellow-500/20 text-yellow-300">El plan de este negocio no incluye citas (desde Secretaria): aunque las actives aquí, el asistente no las agendará.</p>
      )}

      <form action={action} className="space-y-3">
        <input type="hidden" name="organization_id" value={organizationId} />
        <label className="flex items-center gap-2 text-xs"><input type="checkbox" name="enabled" defaultChecked={s.enabled} /> Activar citas en el asistente</label>
        <label className="flex items-center gap-2 text-xs"><input type="checkbox" name="autoConfirm" defaultChecked={s.autoConfirm} /> Confirmar al instante (si no, una persona la confirma)</label>

        <div className="grid grid-cols-2 gap-2">
          <label className="block text-xs">Duración de cada cita (min)
            <input name="slotMinutes" type="number" min={10} max={240} step={5} defaultValue={s.slotMinutes} className={input} />
          </label>
          <label className="block text-xs">Citas a la misma hora
            <input name="capacity" type="number" min={1} max={20} defaultValue={s.capacity} className={input} />
          </label>
          <label className="block text-xs">Anticipación mínima (horas)
            <input name="minNoticeHours" type="number" min={0} max={168} defaultValue={s.minNoticeHours} className={input} />
          </label>
          <label className="block text-xs">Hasta cuántos días adelante
            <input name="maxDaysAhead" type="number" min={1} max={180} defaultValue={s.maxDaysAhead} className={input} />
          </label>
        </div>

        <div className="text-xs space-y-1">
          <p className="font-medium">Horario de atención (vacío = cerrado)</p>
          {WEEKDAYS.map((d) => (
            <div key={d} className="flex items-center gap-2">
              <span className="w-20">{WEEKDAY_LABEL[d]}</span>
              <input name={`from_${d}`} type="time" defaultValue={s.week[d][0]?.from ?? ''} className="px-2 py-1 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--surface-raised))]" />
              <span>a</span>
              <input name={`to_${d}`} type="time" defaultValue={s.week[d][0]?.to ?? ''} className="px-2 py-1 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--surface-raised))]" />
            </div>
          ))}
        </div>

        <label className="block text-xs">Días cerrados (feriados), uno por línea, formato 2026-12-25
          <textarea name="closedDates" rows={2} defaultValue={s.closedDates.join('\n')} className={input} />
        </label>

        <button disabled={pending} className="px-3 py-1.5 rounded-lg bg-[hsl(var(--brand))] text-white text-xs font-medium hover:opacity-90 disabled:opacity-50 flex items-center gap-1.5">
          {pending && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Guardar horario
        </button>
        {!pending && state.success && <p className="text-xs text-green-400 flex items-center gap-1"><CheckCircle className="w-3.5 h-3.5" /> Guardado.</p>}
        {!pending && !state.success && state.error && <p className="text-xs text-red-400">{state.error}</p>}
      </form>
    </div>
  )
}
