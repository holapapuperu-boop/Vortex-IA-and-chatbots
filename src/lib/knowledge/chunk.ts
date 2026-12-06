// Parte un texto largo en trozos para poder buscar solo los relevantes (puro, sin red ni base).

export const DEFAULT_CHUNK_CHARS = 1000
/** La base de datos acepta hasta 5000 caracteres por trozo (ver migración 010). */
export const MAX_CHUNK_CHARS = 4000

export function normalizeText(raw: string): string {
  return raw
    .replace(/\r\n?/g, '\n')
    .replace(/\u0000/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** Divide un párrafo demasiado largo por oraciones y, si hace falta, a la fuerza. */
function splitLong(paragraph: string, max: number): string[] {
  const out: string[] = []
  let current = ''
  const push = () => {
    if (current.trim()) out.push(current.trim())
    current = ''
  }
  for (const sentence of paragraph.split(/(?<=[.!?…])\s+/)) {
    if (sentence.length > max) {
      push()
      for (let i = 0; i < sentence.length; i += max) out.push(sentence.slice(i, i + max).trim())
      continue
    }
    if (current && current.length + sentence.length + 1 > max) push()
    current += (current ? ' ' : '') + sentence
  }
  push()
  return out.filter(Boolean)
}

export function chunkText(raw: string, maxChars = DEFAULT_CHUNK_CHARS): string[] {
  const max = Math.min(Math.max(Math.floor(maxChars), 200), MAX_CHUNK_CHARS)
  const text = normalizeText(raw)
  if (!text) return []

  const chunks: string[] = []
  let current = ''
  const flush = () => {
    if (current.trim()) chunks.push(current.trim())
    current = ''
  }

  for (const paragraph of text.split(/\n{2,}/)) {
    const p = paragraph.trim()
    if (!p) continue
    const pieces = p.length > max ? splitLong(p, max) : [p]
    for (const piece of pieces) {
      if (current && current.length + piece.length + 2 > max) flush()
      current += (current ? '\n\n' : '') + piece
    }
  }
  flush()
  return chunks
}
