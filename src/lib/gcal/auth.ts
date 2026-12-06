// Token de acceso de la cuenta de servicio: JWT firmado con RS256 → https://oauth2.googleapis.com/token. Sin librerías.
import { createSign } from 'node:crypto'
import type { ServiceAccount } from './credentials'

export const TOKEN_URL = 'https://oauth2.googleapis.com/token'
export const SCOPE = 'https://www.googleapis.com/auth/calendar'
export type Fetch = typeof fetch

const b64url = (b: Buffer | string) => Buffer.from(b).toString('base64url')

export function buildAssertion(sa: ServiceAccount, nowMs: number): string {
  const iat = Math.floor(nowMs / 1000)
  const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const body = b64url(JSON.stringify({ iss: sa.email, scope: SCOPE, aud: TOKEN_URL, iat, exp: iat + 3600 }))
  const sig = createSign('RSA-SHA256').update(`${head}.${body}`).sign(sa.privateKey)
  return `${head}.${body}.${b64url(sig)}`
}

export class GoogleError extends Error {
  constructor(message: string, readonly status: number) { super(message) }
}

export interface TokenSource { get(): Promise<string> }

/** Pide un token y lo reutiliza hasta 5 minutos antes de que venza. */
export function createTokenSource(sa: ServiceAccount, f: Fetch = fetch, now: () => number = Date.now): TokenSource {
  let cached: { token: string; expires: number } | null = null
  return {
    async get() {
      if (cached && cached.expires - 300_000 > now()) return cached.token
      const res = await f(TOKEN_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: buildAssertion(sa, now()) }),
        signal: AbortSignal.timeout(8000),
      })
      const j = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string; error_description?: string }
      if (!res.ok || !j.access_token) throw new GoogleError(`Google rechazó las credenciales (${j.error ?? res.status}${j.error_description ? `: ${j.error_description}` : ''})`, res.status)
      cached = { token: j.access_token, expires: now() + (j.expires_in ?? 3600) * 1000 }
      return cached.token
    },
  }
}
