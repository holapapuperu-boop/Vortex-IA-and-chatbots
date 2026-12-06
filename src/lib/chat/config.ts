// Configuración de presentación del chat que cada negocio puede personalizar sin tocar código.
// Funciones puras: sin acceso a red ni a variables de entorno.

/** Atajos por defecto: sirven para cualquier tipo de negocio. Cada asistente puede definir los suyos. */
export const DEFAULT_QUICK_REPLIES = ['¿Qué ofrecen?', '¿Cuál es su horario?', '¿Dónde están ubicados?']
export const MAX_QUICK_REPLIES = 4
export const MAX_QUICK_REPLY_CHARS = 60
export const MAX_WELCOME_CHARS = 300

export const DEFAULT_WELCOME = '¡Hola! Soy {asistente}, el asistente virtual de {negocio}. ¿En qué te puedo ayudar?'

/** Reemplaza {asistente} y {negocio} en el saludo configurado por el negocio. */
export function resolveWelcome(
  template: string | null | undefined,
  vars: { assistantName: string; businessName: string }
): string {
  const base = template?.trim() ? template.trim().slice(0, MAX_WELCOME_CHARS) : DEFAULT_WELCOME
  return base.replaceAll('{asistente}', vars.assistantName).replaceAll('{negocio}', vars.businessName)
}

/** Limpia la lista configurada (recorta, quita vacíos y repetidos, aplica topes) o usa los atajos por defecto. */
export function resolveQuickReplies(list: readonly string[] | null | undefined): string[] {
  const seen = new Set<string>()
  const clean: string[] = []
  for (const raw of list ?? []) {
    const text = typeof raw === 'string' ? raw.trim().slice(0, MAX_QUICK_REPLY_CHARS) : ''
    if (!text || seen.has(text)) continue
    seen.add(text)
    clean.push(text)
    if (clean.length >= MAX_QUICK_REPLIES) break
  }
  return clean.length > 0 ? clean : [...DEFAULT_QUICK_REPLIES]
}
