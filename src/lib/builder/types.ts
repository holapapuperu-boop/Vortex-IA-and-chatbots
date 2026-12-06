// Constructor guiado de asistentes: tipos. Puro. Una PLANTILLA es un conjunto de reglas y valores iniciales ya pensados
// para un tipo de negocio; el administrador la elige y la edita. Las plantillas son DATOS (library.ts): agregar un
// rubro = agregar un objeto, nunca código del motor.
import type { ToolId } from '../assistant-config/tools'

export const RULE_GROUPS = ['tono', 'precios', 'ventas', 'citas', 'seguridad', 'politicas', 'escalamiento'] as const
export type RuleGroup = (typeof RULE_GROUPS)[number]

export const GROUP_LABEL: Record<RuleGroup, string> = {
  tono: 'Tono y estilo',
  precios: 'Precios y pagos',
  ventas: 'Ventas y promociones',
  citas: 'Citas y reservas',
  seguridad: 'Seguridad y límites',
  politicas: 'Políticas del negocio',
  escalamiento: 'Cuándo pasar a una persona',
}

export interface RuleDef {
  /** Estable: el servidor identifica la regla por este id, nunca por su texto */
  id: string
  group: RuleGroup
  /** Nombre corto para la lista */
  title: string
  /** Texto que irá a las instrucciones. Admite {negocio}. Editable por el administrador. */
  text: string
  /** ¿Viene activada al elegir la plantilla? */
  defaultOn: boolean
}

export interface ChecklistItem {
  item: string
  why: string
}

export interface BusinessTemplate {
  id: string
  label: string
  summary: string
  /** Palabras (sin tildes, minúsculas) para buscar y para sugerir la plantilla según el rubro del negocio */
  keywords: string[]
  /** Plantilla de Excel de catálogo que le corresponde (ver knowledge/template.ts) */
  catalogKindId: string
  /** Nombre sugerido del asistente */
  assistantName: string
  tone: string
  welcome: string
  quickReplies: string[]
  rules: RuleDef[]
  /** Herramientas que se sugieren; el plan decide cuáles quedan realmente activas */
  tools: ToolId[]
  restrictions: { sensitiveBusiness: boolean; volatilePricing: boolean }
  /** Qué debe aportar el negocio para que el asistente responda bien */
  dataChecklist: ChecklistItem[]
}

export const MAX_RULE_CHARS = 400
export const MAX_CUSTOM_RULES = 8
export const MAX_CUSTOM_RULE_CHARS = 300
export const MAX_NOTES_CHARS = 600
/** Tope de `assistants.system_instructions` (ver assistant-actions.ts) */
export const MAX_INSTRUCTIONS_CHARS = 4000
