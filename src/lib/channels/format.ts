// Texto de respuesta para WhatsApp: puro.

/** WhatsApp admite 4096 caracteres y Twilio 1600; se deja margen. */
export const WHATSAPP_MAX_CHARS = 1500

/**
 * WhatsApp no entiende Markdown de web: **negrita** → *negrita*, se quitan encabezados (#) y enlaces [texto](url) → texto (url).
 * Si el texto es muy largo se corta en un final de frase o de palabra.
 */
export function formatForWhatsApp(text: string, max = WHATSAPP_MAX_CHARS): string {
  let t = text
    .replace(/\r\n?/g, '\n')
    .replace(/\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)/g, '$1 ($2)')
    .replace(/\*\*([^*\n]+)\*\*/g, '*$1*')
    .replace(/__([^_\n]+)__/g, '_$1_')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-*]\s+/gm, '• ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  if (t.length <= max) return t
  t = t.slice(0, max - 1)
  const stop = Math.max(t.lastIndexOf('. '), t.lastIndexOf('\n'), t.lastIndexOf('? '), t.lastIndexOf('! '))
  t = stop > max * 0.6 ? t.slice(0, stop + 1) : t.slice(0, Math.max(t.lastIndexOf(' '), max * 0.6))
  return `${t.trim()}…`
}
