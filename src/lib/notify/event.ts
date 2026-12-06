// Evento que el chat entrega cuando un cliente necesita a una persona. Solo tipos: lo importan el núcleo del chat
// (que no puede depender del servidor) y el servicio de avisos.
export interface NotifyEvent {
  /** handoff: el asistente transfirió la conversación · lead: el cliente dejó sus datos después */
  kind: 'handoff' | 'lead' | 'appointment'
  orgId: string
  conversationId: string
  reason: string | null
  contact: { name: string | null; phone: string | null; email: string | null } | null
  /** Solo en kind 'appointment' */
  appointment?: { when: string; service: string | null; confirmed: boolean }
}

/** Por qué el asistente no atendió un mensaje (la conversación queda pendiente para una persona). */
export type UnattendedReason = 'outside_hours' | 'ai_error' | 'quota'

/** Evento del canal de WhatsApp: un cliente escribió y el asistente no pudo atenderlo; hay que avisar al negocio. */
export interface UnattendedEvent {
  orgId: string
  conversationId: string
  reason: UnattendedReason
  /** Texto del cliente (para el aviso); el servicio lo recorta y lo trata como no confiable */
  customerText: string | null
  /** Teléfono o dirección con la que escribió (formateable) */
  contact: string | null
}
