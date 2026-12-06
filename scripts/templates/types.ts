/**
 * Plantilla de negocio de VORTEX Engine.
 *
 * Una plantilla es SOLO DATOS: quién es el negocio, cómo se comporta su asistente y qué sabe.
 * El motor (chat, sesiones, aislamiento, cuotas, persistencia) es el mismo para todos; para
 * incorporar un rubro nuevo se agrega un archivo con esta forma y se registra en index.ts.
 * No hay código de chatbot por negocio.
 */
export interface BusinessTemplate {
  org: {
    name: string
    /** Dirección pública del chat: /chat/{slug}. Minúsculas, números y guiones. */
    slug: string
    description: string
    business_type: string
    contact_email: string
    phone: string
    address: string
  }
  assistant: {
    name: string
    description: string
    /** Reglas y tono propios de ESTE rubro (el motor ya trae las reglas generales). */
    instructions: string
    /** Admite {asistente} y {negocio}. Si falta, se usa el saludo genérico. */
    welcome_message?: string
    /** Hasta 4 atajos de preguntas. Si faltan, se usan los genéricos. */
    quick_replies?: string[]
    temperature?: number
  }
  knowledge: { title: string; category: string; content: string }[]
}
