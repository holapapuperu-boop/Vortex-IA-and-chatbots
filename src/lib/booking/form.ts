// Convierte el formulario del administrador en una configuración de citas válida. Puro (recibe un lector de campos).
import { BookingSettingsSchema, WEEKDAYS, type BookingSettings } from './settings'

export type FormReader = (name: string) => string | null

export function parseBookingForm(get: FormReader): { ok: true; settings: BookingSettings } | { ok: false; error: string } {
  const num = (n: string) => Number(String(get(n) ?? '').trim())
  const week: Record<string, { from: string; to: string }[]> = {}
  for (const d of WEEKDAYS) {
    const from = (get(`from_${d}`) ?? '').trim()
    const to = (get(`to_${d}`) ?? '').trim()
    week[d] = from && to ? [{ from, to }] : [] // vacío = cerrado
  }
  const closedDates = (get('closedDates') ?? '').split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean)
  const r = BookingSettingsSchema.safeParse({
    enabled: get('enabled') === 'on',
    autoConfirm: get('autoConfirm') === 'on',
    slotMinutes: num('slotMinutes'),
    capacity: num('capacity'),
    minNoticeHours: num('minNoticeHours'),
    maxDaysAhead: num('maxDaysAhead'),
    week,
    closedDates: [...new Set(closedDates)],
  })
  if (!r.success) {
    const i = r.error.issues[0]
    return { ok: false, error: `${i.message}${i.path.length ? ` (${i.path.join(' › ')})` : ''}` }
  }
  if (r.data.enabled && WEEKDAYS.every((d) => r.data.week[d].length === 0)) return { ok: false, error: 'Para activar las citas define el horario de al menos un día.' }
  return { ok: true, settings: r.data }
}
