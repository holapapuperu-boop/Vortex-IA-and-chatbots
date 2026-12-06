// Capa de canales de mensajería, independiente del proveedor.
//
// Todo lo que sabe de un proveedor (Twilio, Meta Cloud API, otro) vive en UN archivo "adaptador" que cumple
// `ChannelAdapter`. El resto del sistema (asistente, cuotas, transferencia a una persona, avisos) solo habla con
// estos tipos. Cambiar de proveedor = escribir/activar otro adaptador y cambiar el campo `provider` de la conexión.
// Solo tipos: lo importan el núcleo (sin dependencias de servidor), los adaptadores y las pruebas.
import type { MediaPart } from '../ai/types'

/** Variables de entorno (o un objeto equivalente en las pruebas). */
export type Env = Record<string, string | undefined>

/** Petición del proveedor, ya leída. `url` es la dirección PÚBLICA exacta que el proveedor llamó (la firma depende de ella). */
export interface WebhookRequest {
  method: string
  url: string
  /** Nombres de cabecera en minúsculas */
  headers: Record<string, string>
  /** Cuerpo tal cual llegó (la firma se calcula sobre él, así que no se reinterpreta antes de verificar) */
  rawBody: string
  query: Record<string, string>
}

export type { MediaPart }

/** Un mensaje entrante, normalizado: igual sin importar el proveedor. */
export interface InboundMessage {
  provider: string
  /** Id único del mensaje en el proveedor (sirve para no procesar dos veces el mismo) */
  externalId: string
  /** Qué línea del negocio recibió el mensaje, tal como la identifica el proveedor (Twilio: número; Meta: phone-number-id) */
  routeKey: string
  /** Dirección del cliente a la que se contesta: su número internacional (+503…) o, en Baileys, su dirección de WhatsApp */
  from: string
  /**
   * Teléfono real del cliente, si el canal lo conoce. Si no se indica, se usa `from`. `null` = no se sabe
   * (WhatsApp a veces oculta el número detrás de una dirección interna): nunca se inventa uno a partir de `from`.
   */
  phone?: string | null
  /** Texto del mensaje; vacío si solo mandó una foto, nota de voz, etc. */
  text: string
  profileName: string | null
  /** El mensaje junta varios mensajes seguidos del cliente (un "turno"): admite más texto que un mensaje suelto */
  batched?: boolean
  /** Notas de voz e imágenes del mensaje (solo los canales que las soportan) */
  media?: MediaPart[]
  /** Llegó fuera del horario de atención del negocio: se guarda para que una persona lo vea, pero el asistente no contesta */
  outsideHours?: boolean
  /**
   * Reintento de un turno ya recibido (cola persistente): si el mensaje ya estaba guardado, en vez de descartarlo como
   * duplicado se retoma donde quedó (reenviar la respuesta ya generada, o generarla si faltaba).
   */
  resume?: boolean
}

/** Mensaje entrante en el formato estándar del motor (independiente del proveedor). */
export type StandardIncomingMessage = InboundMessage

/**
 * Contrato mínimo de un proveedor de WhatsApp frente al resto del sistema. El motor de IA y la base de conversaciones
 * solo conocen esto: pasar de Baileys a la API oficial (u otro) es escribir otro proveedor, no tocar el motor.
 */
export interface WhatsAppProvider {
  readonly id: string
  sendText(organizationId: string, to: string, text: string, idempotencyKey?: string): Promise<SendResult>
  /** Convierte lo que mandó el proveedor al formato estándar. Lanza si el contenido no es válido. */
  normalizeIncomingPayload(rawPayload: unknown): StandardIncomingMessage[]
}

export interface SendInput {
  routeKey: string
  /** Número del cliente (+503…) */
  to: string
  text: string
  /**
   * Clave que identifica esta respuesta: si se envía dos veces con la misma clave (reintento tras una caída), el proveedor
   * que la soporta (Baileys) no la entrega dos veces. Los demás proveedores la ignoran.
   */
  idempotencyKey?: string
}

export interface SendResult {
  ok: boolean
  externalId?: string
  /** Texto corto y seguro para mostrar al administrador (nunca incluye claves) */
  error?: string
}

export interface ChannelAdapter {
  /** Identificador en la URL del webhook y en `channel_connections.provider` */
  readonly id: string
  readonly label: string
  /** Variables de entorno que necesita (para decirle al administrador qué falta) */
  readonly requiredEnv: readonly string[]
  /** Tamaño máximo del cuerpo del webhook (por defecto 64 000 caracteres; los canales con archivos necesitan más) */
  readonly maxBodyChars?: number
  /** Qué escribir en el campo "línea" al conectar un negocio (ayuda en pantalla) */
  readonly routeKeyHelp: string
  isConfigured(env: Env): boolean
  /** Verificación inicial que algunos proveedores hacen con GET (Meta). null = este proveedor no la usa. */
  handshake?(req: WebhookRequest, env: Env): { status: number; body: string } | null
  /** ¿La petición realmente viene del proveedor? Sin firma válida no se procesa nada. */
  verifySignature(req: WebhookRequest, env: Env): boolean
  /** Mensajes de la petición. Avisos de estado/entrega y mensajes no soportados se omiten. */
  parse(req: WebhookRequest): InboundMessage[]
  /** Respuesta inmediata que el proveedor espera (el trabajo real se hace después de responder). */
  ack(): { status: number; contentType: string; body: string }
  send(input: SendInput, env: Env, fetchImpl?: typeof fetch): Promise<SendResult>
}
