// Fechas y horas en la zona horaria del negocio, sin librerías. Puro.
const fmtCache = new Map<string, Intl.DateTimeFormat>()
function fmt(tz: string) {
  let f = fmtCache.get(tz)
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short' })
    fmtCache.set(tz, f)
  }
  return f
}

export function isValidTimeZone(tz: string): boolean {
  try {
    fmt(tz)
    return true
  } catch {
    return false
  }
}

export interface ZonedParts { date: string; time: string; weekday: 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun' }

export function zonedParts(d: Date, tz: string): ZonedParts {
  const p: Record<string, string> = {}
  for (const x of fmt(tz).formatToParts(d)) p[x.type] = x.value
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour === '24' ? '00' : p.hour}:${p.minute}`, weekday: p.weekday.slice(0, 3).toLowerCase() as ZonedParts['weekday'] }
}

const asUtc = (date: string, time: string) => {
  const [y, m, d] = date.split('-').map(Number)
  return Date.UTC(y, m - 1, d, Number(time.slice(0, 2)), Number(time.slice(3, 5)))
}

/** Instante UTC de "esta fecha y hora en la zona del negocio". null si la fecha no existe (30 de febrero). */
export function zonedToUtc(date: string, time: string, tz: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null
  const guess = asUtc(date, time)
  const check = (ms: number) => {
    const z = zonedParts(new Date(ms), tz)
    return asUtc(z.date, z.time) - ms // desfase de la zona en ese instante
  }
  let utc = guess - check(guess)
  utc = guess - check(utc) // segunda pasada por si hubo cambio de horario
  const back = zonedParts(new Date(utc), tz)
  return back.date === date && back.time === time ? new Date(utc) : null
}

/** Suma días a una fecha 'YYYY-MM-DD' (calendario puro, sin zonas). */
export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}

export function weekdayOf(date: string): ZonedParts['weekday'] {
  return (['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const)[new Date(`${date}T12:00:00Z`).getUTCDay()]
}
