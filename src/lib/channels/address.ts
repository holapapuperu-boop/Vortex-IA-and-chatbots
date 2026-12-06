// Números de teléfono: puro.

/**
 * Normaliza "whatsapp:+503 7000-0000", "50370000000" o "+50370000000" a "+50370000000".
 * Devuelve null si no parece un número (8–15 dígitos, como máximo, según E.164).
 */
export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null
  const digits = raw.replace(/^[a-z]+:/i, '').replace(/\D/g, '')
  if (digits.length < 8 || digits.length > 15) return null
  return `+${digits}`
}
