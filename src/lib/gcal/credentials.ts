// Credenciales de la cuenta de servicio de Google (una para toda la plataforma; cada negocio comparte SU calendario con ella). Puro.
export interface ServiceAccount { email: string; privateKey: string }

const fixKey = (k: string) => k.replace(/\\n/g, '\n').trim()

/**
 * Acepta GOOGLE_SERVICE_ACCOUNT_JSON (el archivo .json completo, en una sola línea) o el par
 * GOOGLE_SERVICE_ACCOUNT_EMAIL + GOOGLE_PRIVATE_KEY. Devuelve null si no hay credenciales válidas.
 */
export function readServiceAccount(env: Record<string, string | undefined>): ServiceAccount | null {
  const json = env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim()
  if (json) {
    try {
      const o = JSON.parse(json) as { client_email?: unknown; private_key?: unknown }
      if (typeof o.client_email === 'string' && typeof o.private_key === 'string') return validate({ email: o.client_email, privateKey: fixKey(o.private_key) })
    } catch {
      return null
    }
    return null
  }
  const email = env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim()
  const key = env.GOOGLE_PRIVATE_KEY
  return email && key ? validate({ email, privateKey: fixKey(key) }) : null
}

const validate = (a: ServiceAccount): ServiceAccount | null =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a.email) && /-----BEGIN (RSA )?PRIVATE KEY-----[\s\S]+-----END (RSA )?PRIVATE KEY-----/.test(a.privateKey) ? a : null
