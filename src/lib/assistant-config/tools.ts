// Catálogo de herramientas del asistente (datos puros, sin acceso a red ni a la base).
// Una herramienta es una CAPACIDAD que el Engine puede ejecutar en el servidor. Que esté aquí no la
// activa: la activa la configuración del asistente Y el plan. El modelo de IA nunca decide permisos.

export const TIER_IDS = ['atencion', 'secretaria', 'maximo'] as const
export type TierId = (typeof TIER_IDS)[number]

export const TOOL_IDS = [
  'registrar_solicitud', // guarda nombre/contacto/necesidad del cliente y avisa a una persona
  'avisar_persona', // transferencia a una persona real (venta por cerrar, cita pedida, queja)
  'info_sucursales', // ubicación y datos de sucursales (sale de la base de conocimiento)
  'agendar_cita', // crear citas/reuniones
  'gestionar_cita', // confirmar, reprogramar, cancelar
  'recordatorios', // recordatorios de cita (mensajes iniciados por el negocio: tienen costo en WhatsApp)
  'catalogo_cotizacion', // catálogo y cotizaciones automáticas
  'seguimiento', // seguimiento a quien no contestó
  'reportes_mensuales',
  'mensajes_masivos', // difusión con plantillas aprobadas
] as const
export type ToolId = (typeof TOOL_IDS)[number]

export interface ToolDefinition {
  id: ToolId
  label: string
  description: string
  /** Plan más bajo que la incluye */
  minTier: TierId
  /** Se bloquea si el negocio está marcado como sensible. */
  blockedForSensitiveBusiness?: boolean
  /** Se bloquea si el negocio tiene precios que fluctúan. */
  blockedForVolatilePricing?: boolean
  /** Todavía no implementada en el Engine (solo declarada en el catálogo). */
  implemented: boolean
}

export const TOOL_CATALOG: Record<ToolId, ToolDefinition> = {
  registrar_solicitud: {
    id: 'registrar_solicitud',
    label: 'Registrar solicitud o prospecto',
    description: 'Guarda los datos del cliente y su necesidad, y avisa a una persona del negocio.',
    minTier: 'atencion',
    implemented: true, // formulario tras la transferencia + bandeja "Solicitudes" (migración 011)
  },
  avisar_persona: {
    id: 'avisar_persona',
    label: 'Pasar a una persona',
    description: 'Transfiere la conversación a una persona real (venta por cerrar, cita pedida, queja).',
    minTier: 'atencion',
    implemented: true, // marcador [[HANDOFF]] de la Fase 1
  },
  info_sucursales: {
    id: 'info_sucursales',
    label: 'Ubicación y sucursales',
    description: 'Responde dónde están y cómo llegar, con los datos cargados por el negocio.',
    minTier: 'atencion',
    implemented: true, // responde desde la base de conocimiento
  },
  agendar_cita: {
    id: 'agendar_cita',
    label: 'Agendar citas y reuniones',
    description: 'Crea citas en la agenda del negocio.',
    minTier: 'secretaria',
    implemented: true,
  },
  gestionar_cita: {
    id: 'gestionar_cita',
    label: 'Confirmar, reprogramar y cancelar citas',
    description: 'Cambia el estado de citas existentes.',
    minTier: 'secretaria',
    implemented: false,
  },
  recordatorios: {
    id: 'recordatorios',
    label: 'Recordatorios de cita',
    description: 'Envía recordatorios antes de cada cita.',
    minTier: 'secretaria',
    implemented: false,
  },
  catalogo_cotizacion: {
    id: 'catalogo_cotizacion',
    label: 'Catálogo y cotización automática',
    description: 'Muestra productos o servicios y arma cotizaciones con precios cargados por el negocio.',
    minTier: 'maximo',
    blockedForSensitiveBusiness: true,
    blockedForVolatilePricing: true,
    implemented: false,
  },
  seguimiento: {
    id: 'seguimiento',
    label: 'Seguimiento a quien no contestó',
    description: 'Retoma conversaciones sin respuesta.',
    minTier: 'maximo',
    implemented: false,
  },
  reportes_mensuales: {
    id: 'reportes_mensuales',
    label: 'Reportes mensuales',
    description: 'Resumen mensual de conversaciones, solicitudes y citas.',
    minTier: 'maximo',
    implemented: false,
  },
  mensajes_masivos: {
    id: 'mensajes_masivos',
    label: 'Mensajes masivos',
    description: 'Difusión a muchos contactos con plantillas aprobadas.',
    minTier: 'maximo',
    implemented: false,
  },
}
