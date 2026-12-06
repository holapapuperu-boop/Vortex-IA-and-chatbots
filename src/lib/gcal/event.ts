// De una cita de VORTEX a un evento de Google Calendar. Puro.
export interface ApptForEvent {
  id: string
  customer_name: string
  customer_contact: string | null
  service: string | null
  start_at: string
  end_at: string | null
  status: string
}

const clean = (s: string, max: number) => s.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)

export interface GEventBody {
  summary: string
  description: string
  start: { dateTime: string; timeZone: string }
  end: { dateTime: string; timeZone: string }
  status: 'tentative' | 'confirmed'
  extendedProperties: { private: { vortexAppointmentId: string } }
}

export function toGoogleEvent(a: ApptForEvent, tz: string, defaultMinutes = 30): GEventBody {
  const start = new Date(a.start_at)
  const end = a.end_at ? new Date(a.end_at) : new Date(start.getTime() + defaultMinutes * 60_000)
  const who = clean(a.customer_name, 80) || 'Cliente'
  const lines = [
    `Cliente: ${who}`,
    a.customer_contact ? `Contacto: ${clean(a.customer_contact, 60)}` : '',
    a.service ? `Servicio: ${clean(a.service, 120)}` : '',
    a.status === 'pending' ? 'Estado: por confirmar' : '',
    'Agendada por el asistente de VORTEX.',
  ].filter(Boolean)
  return {
    summary: `${a.service ? clean(a.service, 60) + ' · ' : ''}${who}${a.status === 'pending' ? ' (por confirmar)' : ''}`,
    description: lines.join('\n'),
    start: { dateTime: start.toISOString(), timeZone: tz },
    end: { dateTime: end.toISOString(), timeZone: tz },
    status: a.status === 'pending' ? 'tentative' : 'confirmed',
    extendedProperties: { private: { vortexAppointmentId: a.id } },
  }
}
