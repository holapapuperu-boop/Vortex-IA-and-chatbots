// Cómo se muestra en el panel el estado de la sesión de WhatsApp (Baileys). Puro: sin red ni datos.

export interface WaView {
  label: string
  tone: 'ok' | 'wait' | 'warn' | 'bad'
  /** Qué debe hacer el administrador (vacío si nada) */
  hint: string
  /** El panel debe consultar el estado cada pocos segundos (hay algo en marcha) */
  live: boolean
}

export function describeWaState(state: string | null | undefined, opts: { attempts?: number; maxAttempts?: number; nextRetryAt?: string | null; now?: number } = {}): WaView {
  const attempts = opts.attempts ?? 0
  const max = opts.maxAttempts ?? 10
  switch (state) {
    case 'connected':
      return { label: 'Conectado', tone: 'ok', hint: '', live: false }
    case 'connecting':
      return { label: 'Conectando…', tone: 'wait', hint: '', live: true }
    case 'qr':
      return { label: 'Esperando que escanees el QR', tone: 'wait', hint: 'En el teléfono del negocio: WhatsApp → Dispositivos vinculados → Vincular un dispositivo.', live: true }
    case 'reconnecting': {
      const when = opts.nextRetryAt ? Date.parse(opts.nextRetryAt) : NaN
      const secs = Number.isFinite(when) ? Math.max(0, Math.round((when - (opts.now ?? Date.now())) / 1000)) : null
      const retry = secs === null ? '' : secs <= 1 ? ', reintentando ahora' : secs < 90 ? `, próximo intento en ${secs} s` : `, próximo intento en ${Math.round(secs / 60)} min`
      return { label: `Reconectando (intento ${Math.max(attempts, 1)} de ${max}${retry})`, tone: 'warn', hint: 'Suele ser pasajero. Si pasan varios intentos, revisa la conexión a internet del servidor.', live: true }
    }
    case 'qr_expired':
      return { label: 'El QR venció', tone: 'warn', hint: 'Pulsa "Mostrar QR" para generar uno nuevo.', live: false }
    case 'disconnected':
      return { label: 'Desvinculado', tone: 'warn', hint: 'Pulsa "Mostrar QR" y escanéalo con el WhatsApp del negocio.', live: false }
    case 'replaced':
      return { label: 'Sesión abierta en otro lugar', tone: 'bad', hint: 'Hay otra copia del servidor o WhatsApp Web usando esta sesión. Deja una sola y pulsa "Reconectar".', live: false }
    case 'banned':
      return { label: 'WhatsApp restringió el número', tone: 'bad', hint: 'No se reintenta solo. Espera unas horas y pulsa "Reconectar"; si persiste, el número pudo ser bloqueado por WhatsApp.', live: false }
    case 'failed':
      return { label: 'Sin conexión (reintentos agotados)', tone: 'bad', hint: 'Pulsa "Reconectar". Si no funciona, desvincula y vuelve a escanear el QR.', live: false }
    default:
      return { label: 'Sin conectar', tone: 'wait', hint: 'Pulsa "Conectar WhatsApp" para mostrar el QR.', live: false }
  }
}

/** Dirección de WhatsApp → texto legible: "+503 7777 0000" para números; las direcciones internas (@lid) no son un teléfono. */
export function formatContact(raw: string | null | undefined): string {
  if (!raw) return 'Cliente'
  const m = /^(\d{8,15})(?::\d+)?@s\.whatsapp\.net$/.exec(raw)
  if (m) return `+${m[1]}`
  if (/@lid$/.test(raw)) return 'Cliente de WhatsApp (número oculto)'
  return raw
}
