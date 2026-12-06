// Configuración de citas de un negocio (la guarda un administrador de VORTEX). Puro.
import { z } from 'zod'

export const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const
export type Weekday = (typeof WEEKDAYS)[number]
export const WEEKDAY_LABEL: Record<Weekday, string> = { mon: 'Lunes', tue: 'Martes', wed: 'Miércoles', thu: 'Jueves', fri: 'Viernes', sat: 'Sábado', sun: 'Domingo' }

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/
export const toMinutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5))

const Range = z.object({ from: z.string().regex(HHMM, 'Hora inválida'), to: z.string().regex(HHMM, 'Hora inválida') }).strict()
  .refine((r) => toMinutes(r.from) < toMinutes(r.to), 'La hora de cierre debe ser posterior a la de apertura')

const DAY = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida')

export const BookingSettingsSchema = z
  .object({
    enabled: z.boolean().default(false),
    /** Duración de cada cita (y separación entre horarios disponibles) */
    slotMinutes: z.number().int().min(10).max(240).default(30),
    /** Cuántas citas pueden coincidir en el mismo horario (por ejemplo, número de sillas o profesionales) */
    capacity: z.number().int().min(1).max(20).default(1),
    /** Anticipación mínima para agendar */
    minNoticeHours: z.number().int().min(0).max(168).default(2),
    maxDaysAhead: z.number().int().min(1).max(180).default(30),
    /** true = la cita queda confirmada al instante; false = una persona la confirma */
    autoConfirm: z.boolean().default(false),
    week: z
      .object(Object.fromEntries(WEEKDAYS.map((d) => [d, z.array(Range).max(4).default([])])) as Record<Weekday, z.ZodDefault<z.ZodArray<typeof Range>>>)
      .strict()
      .default({ mon: [], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [] }),
    closedDates: z.array(DAY).max(60).default([]),
  })
  .strict()

export type BookingSettings = z.infer<typeof BookingSettingsSchema>

const OFFICE = [{ from: '09:00', to: '17:00' }]
export const DEFAULT_BOOKING: BookingSettings = {
  enabled: false,
  slotMinutes: 30,
  capacity: 1,
  minNoticeHours: 2,
  maxDaysAhead: 30,
  autoConfirm: false,
  week: { mon: OFFICE, tue: OFFICE, wed: OFFICE, thu: OFFICE, fri: OFFICE, sat: [], sun: [] },
  closedDates: [],
}

/** Lee lo guardado en la base; si falta o está dañado devuelve null (citas apagadas: nunca se adivina un horario). */
export function parseBookingSettings(raw: unknown): BookingSettings | null {
  if (raw === null || raw === undefined) return null
  const r = BookingSettingsSchema.safeParse(raw)
  return r.success ? r.data : null
}
