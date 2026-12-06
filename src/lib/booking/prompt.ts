// Reglas de citas que se agregan al prompt cuando el negocio las tiene activas. Puro.
import { WEEKDAYS, WEEKDAY_LABEL, type BookingSettings } from './settings'
import { zonedParts } from './time'
import { formatWhen } from './format'

export function bookingPrompt(s: BookingSettings, tz: string, now: Date): string {
  const z = zonedParts(now, tz)
  const hours = WEEKDAYS.map((d) => `${WEEKDAY_LABEL[d]}: ${s.week[d].length ? s.week[d].map((r) => `${r.from}-${r.to}`).join(', ') : 'cerrado'}`).join('; ')
  return [
    'Citas:',
    `- Hoy es ${formatWhen(z.date, z.time, z.weekday).replace(' a las', ', son las')} (${z.date}). Usa esta fecha para entender "mañana", "el viernes", etc.`,
    `- Horario para citas: ${hours}. Cada cita dura ${s.slotMinutes} minutos.`,
    '- Para agendar necesitas: qué servicio, día, hora y el nombre del cliente. Pídelos con naturalidad, de a poco. No inventes datos.',
    '- Cuando ya tengas TODO, termina tu mensaje con el marcador [[CITA: servicio=...; fecha=AAAA-MM-DD; hora=HH:MM; nombre=...; telefono=...]] (hora en formato 24 h; el teléfono solo si el cliente lo escribió). Usa solo ese marcador, una vez, y nunca lo menciones.',
    '- NUNCA afirmes que la cita quedó registrada o confirmada: el sistema responde si pudo reservarla. Di solo algo como "Voy a registrar tu cita".',
    '- Esta regla reemplaza a la de arriba que dice que no puedes agendar: ahora SÍ puedes registrar citas con el marcador, pero no confirmarlas tú.',
  ].join('\n')
}
