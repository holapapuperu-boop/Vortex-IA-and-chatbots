// Destinatarios de los avisos. Puro: valida, quita repetidos y limita la cantidad.

export const MAX_RECIPIENTS = 5
const EMAIL = /^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]+$/

export function isValidEmail(s: string): boolean {
  return s.length <= 200 && EMAIL.test(s)
}

/** Lista final de correos: válidos, en minúsculas, sin repetir y como máximo MAX_RECIPIENTS (el correo de avisos va primero). */
export function cleanRecipients(candidates: (string | null | undefined)[]): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const c of candidates) {
    const e = c?.trim().toLowerCase()
    if (!e || !isValidEmail(e) || seen.has(e)) continue
    seen.add(e)
    out.push(e)
    if (out.length >= MAX_RECIPIENTS) break
  }
  return out
}
