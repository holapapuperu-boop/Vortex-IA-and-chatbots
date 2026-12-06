import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'

/** Token secreto de la conversación: 256 bits aleatorios. Solo lo conoce el visitante. */
export function generateSessionToken(): string {
  return randomBytes(32).toString('base64url')
}

/** En la base de datos solo se guarda el hash: una filtración de la tabla no permite seguir conversaciones. */
export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export function verifySessionToken(token: string, storedHash: string | null | undefined): boolean {
  if (!storedHash) return false
  const a = Buffer.from(hashSessionToken(token), 'hex')
  const b = Buffer.from(storedHash, 'hex')
  return a.length === b.length && timingSafeEqual(a, b)
}
