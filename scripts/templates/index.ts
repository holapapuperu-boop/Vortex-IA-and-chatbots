import type { BusinessTemplate } from './types'
import { optica } from './optica'
import { veterinaria } from './veterinaria'

/** Para agregar un rubro: crear su archivo de datos y registrarlo aquí. No requiere programar un chatbot. */
export const TEMPLATES: Record<string, BusinessTemplate> = { optica, veterinaria }
export type { BusinessTemplate } from './types'
