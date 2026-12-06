// Contenido de las notificaciones push. Puro. Lo que escribió el cliente es NO confiable: se recorta y se limpia.
import type { UnattendedEvent } from './event'
import { oneLine, UNATTENDED_LABEL } from './templates'

export interface PushPayload {
  title: string
  body: string
  /** Ruta dentro de la app a la que lleva el toque (siempre relativa) */
  url: string
  /** Misma etiqueta = la notificación nueva reemplaza a la anterior en vez de apilarse */
  tag: string
}

export function buildUnattendedPush(e: Pick<UnattendedEvent, 'reason' | 'customerText' | 'contact' | 'conversationId'>, orgName: string): PushPayload {
  const who = oneLine(e.contact ?? 'Un cliente', 40)
  const what = UNATTENDED_LABEL[e.reason] ?? 'Mensaje sin atender'
  const text = e.customerText ? oneLine(e.customerText, 110) : ''
  return {
    title: `WhatsApp sin atender · ${oneLine(orgName, 40) || 'tu negocio'}`,
    body: text ? `${who}: “${text}”` : `${who}. ${what}`,
    url: '/portal/conversations',
    tag: `unattended-${e.conversationId}`,
  }
}

export const TEST_PUSH: PushPayload = {
  title: 'Notificaciones activadas',
  body: 'Así te avisaremos cuando un cliente escriba y nadie pueda atenderlo.',
  url: '/portal/conversations',
  tag: 'vx-test',
}
