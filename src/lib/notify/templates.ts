// Texto de los avisos. Puro. Todo lo que escribió el cliente final se trata como NO confiable:
// se escapa en el HTML, se recorta y no puede meter saltos de línea en el asunto.

export type NoticeKind = 'handoff' | 'lead_contact' | 'test' | 'appointment' | 'unattended'

export const REASON_LABEL: Record<string, string> = {
  venta: 'Quiere comprar',
  cita: 'Quiere agendar una cita',
  queja: 'Tiene una queja',
  consulta: 'Tiene una consulta que el asistente no pudo resolver',
  otra: 'Necesita hablar con una persona',
}

/** Por qué un mensaje de WhatsApp quedó sin atender por el asistente (aviso 'unattended'). */
export const UNATTENDED_LABEL: Record<string, string> = {
  outside_hours: 'Escribió fuera del horario de atención',
  ai_error: 'El asistente no pudo responder (falla del motor de IA)',
  quota: 'Se alcanzó el límite de mensajes del plan',
}

export interface NoticeInput {
  kind: NoticeKind
  /** Solo kind 'unattended': outside_hours | ai_error | quota */
  unattendedReason?: string | null
  orgName: string
  reason: string | null
  /** Lo último que escribió el cliente (más antiguo primero) */
  customerTexts: string[]
  contact: { name: string | null; phone: string | null; email: string | null } | null
  /** Solo kind 'appointment' */
  appointment?: { when: string; service: string | null; confirmed: boolean }
  /** Dirección pública de la app (sin barra final) */
  appUrl: string
}

export interface Notice {
  subject: string
  text: string
  html: string
}

export const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

/** Una sola línea, sin caracteres de control, con tope de largo. */
const CONTROL_CHARS = new RegExp('[\\u0000-\\u001f\\u007f\\u2028\\u2029]+', 'g')
export const oneLine = (s: string, max: number) => s.replace(CONTROL_CHARS, ' ').replace(/\s+/g, ' ').trim().slice(0, max)

const excerpt = (s: string) => oneLine(s, 300)

export function buildNotice(i: NoticeInput): Notice {
  const org = oneLine(i.orgName, 80) || 'tu negocio'
  const reason = REASON_LABEL[i.reason ?? 'otra'] ?? REASON_LABEL.otra
  const texts = i.customerTexts.map(excerpt).filter(Boolean).slice(-3)
  const c = i.contact
  const hasContact = !!(c && (c.phone || c.email))
  const link = `${i.appUrl.replace(/\/+$/, '')}/portal/${i.kind === 'appointment' ? 'appointments' : i.kind === 'unattended' ? 'conversations' : 'leads'}`
  const unattended = UNATTENDED_LABEL[i.unattendedReason ?? ''] ?? 'Un mensaje quedó sin atender'

  let subject: string
  let intro: string
  if (i.kind === 'test') {
    subject = `Aviso de prueba · ${org}`
    intro = `Este es un aviso de prueba de VORTEX para ${org}. Si lo estás leyendo, los avisos de solicitudes están funcionando.`
  } else if (i.kind === 'unattended') {
    subject = `Mensaje de WhatsApp sin atender · ${org}`
    intro = `Un cliente escribió por WhatsApp a ${org} y el asistente no pudo atenderlo. ${unattended}. Responde cuando puedas desde el panel.`
  } else if (i.kind === 'appointment') {
    subject = `Nueva cita ${i.appointment?.confirmed ? 'confirmada' : 'por confirmar'}: ${oneLine(i.appointment?.when ?? '', 60)} · ${org}`
    intro = `El asistente de ${org} registró una cita${i.appointment?.confirmed ? '' : ' que falta confirmar'}.`
  } else if (i.kind === 'lead_contact') {
    subject = `Dejó sus datos: ${oneLine(c?.name ?? 'un cliente', 60)} · ${org}`
    intro = `Un cliente que pidió hablar con una persona acaba de dejar sus datos de contacto en el asistente de ${org}. Contáctalo pronto.`
  } else {
    subject = `${reason} · ${org}`
    intro = `Un cliente escribió al asistente de ${org} y necesita que una persona lo atienda.`
  }
  subject = oneLine(subject, 150)

  const lines: string[] = [intro, '']
  if (i.kind === 'appointment' && i.appointment) {
    lines.push(`Cuándo: ${oneLine(i.appointment.when, 80)}`)
    if (i.appointment.service) lines.push(`Servicio: ${oneLine(i.appointment.service, 120)}`)
    lines.push('')
  } else if (i.kind === 'unattended') lines.push(`Motivo: ${unattended}`, '')
  else if (i.kind !== 'test') lines.push(`Motivo: ${reason}`, '')
  if (texts.length > 0) {
    lines.push('Lo que escribió el cliente:')
    for (const t of texts) lines.push(`  “${t}”`)
    lines.push('')
  }
  if (i.kind !== 'test') {
    if (hasContact) {
      lines.push('Datos de contacto:')
      lines.push(`  Nombre: ${oneLine(c!.name ?? 'Sin nombre', 120)}`)
      if (c!.phone) lines.push(`  Teléfono: ${oneLine(c!.phone, 30)}`)
      if (c!.email) lines.push(`  Correo: ${oneLine(c!.email, 200)}`)
    } else if (i.kind !== 'unattended') {
      lines.push('Todavía no dejó teléfono ni correo. Si los deja, te avisamos de nuevo.')
    }
    lines.push('', `${i.kind === 'appointment' ? 'Ver citas' : i.kind === 'unattended' ? 'Ver conversaciones' : 'Ver solicitudes'}: ${link}`)
  }
  lines.push('', '— Aviso automático de VORTEX')
  const text = lines.join('\n')

  const h: string[] = [`<p>${escapeHtml(intro)}</p>`]
  if (i.kind === 'appointment' && i.appointment) {
    h.push(`<p><b>Cuándo:</b> ${escapeHtml(oneLine(i.appointment.when, 80))}${i.appointment.service ? `<br><b>Servicio:</b> ${escapeHtml(oneLine(i.appointment.service, 120))}` : ''}</p>`)
  } else if (i.kind === 'unattended') h.push(`<p><b>Motivo:</b> ${escapeHtml(unattended)}</p>`)
  else if (i.kind !== 'test') h.push(`<p><b>Motivo:</b> ${escapeHtml(reason)}</p>`)
  if (texts.length > 0) {
    h.push('<p><b>Lo que escribió el cliente:</b></p><ul>')
    for (const t of texts) h.push(`<li>“${escapeHtml(t)}”</li>`)
    h.push('</ul>')
  }
  if (i.kind !== 'test') {
    if (hasContact) {
      h.push('<p><b>Datos de contacto</b><br>')
      h.push(`Nombre: ${escapeHtml(oneLine(c!.name ?? 'Sin nombre', 120))}<br>`)
      if (c!.phone) h.push(`Teléfono: ${escapeHtml(oneLine(c!.phone, 30))}<br>`)
      if (c!.email) h.push(`Correo: ${escapeHtml(oneLine(c!.email, 200))}`)
      h.push('</p>')
    } else if (i.kind !== 'unattended') {
      h.push('<p>Todavía no dejó teléfono ni correo. Si los deja, te avisamos de nuevo.</p>')
    }
    h.push(`<p><a href="${escapeHtml(link)}">${i.kind === 'appointment' ? 'Ver citas' : i.kind === 'unattended' ? 'Ver conversaciones' : 'Ver solicitudes'}</a></p>`)
  }
  h.push('<p style="color:#888;font-size:12px">Aviso automático de VORTEX</p>')

  return { subject, text, html: `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5">${h.join('')}</div>` }
}
