import 'server-only'

/**
 * Cliente de Wompi El Salvador (https://docs.wompi.sv).
 * Credenciales (solo servidor): WOMPI_APP_ID y WOMPI_API_SECRET, del panel https://panel.wompi.sv
 */

const API_URL = 'https://api.wompi.sv'
const TOKEN_URL = 'https://id.wompi.sv/connect/token'
const TIMEOUT_MS = 20_000

export class PaymentError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    /** Detalle crudo de la pasarela: solo para logs y vista de administrador. */
    public readonly detail?: string
  ) {
    super(message)
    this.name = 'PaymentError'
  }
}

function readEnv(key: string): string | null {
  const value = process.env[key]?.trim()
  return !value || value.startsWith('your-') ? null : value
}

export function getWompiCredentials(): { appId: string; apiSecret: string } | null {
  const appId = readEnv('WOMPI_APP_ID')
  const apiSecret = readEnv('WOMPI_API_SECRET')
  return appId && apiSecret ? { appId, apiSecret } : null
}

export const isWompiConfigured = () => getWompiCredentials() !== null

let tokenCache: { token: string; expiresAt: number } | null = null

async function getAccessToken(): Promise<string> {
  const creds = getWompiCredentials()
  if (!creds) throw new PaymentError('Wompi no está configurado (faltan WOMPI_APP_ID / WOMPI_API_SECRET)')

  // Reutiliza el token mientras le queden más de 60 s de vida
  if (tokenCache && tokenCache.expiresAt - 60_000 > Date.now()) return tokenCache.token

  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      audience: 'wompi_api',
      client_id: creds.appId,
      client_secret: creds.apiSecret,
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: 'no-store',
  }).catch((err) => {
    throw new PaymentError('No se pudo conectar con Wompi', undefined, String(err))
  })

  const json = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number }
  if (!res.ok || !json.access_token) {
    throw new PaymentError('Wompi rechazó las credenciales (revisa WOMPI_APP_ID y WOMPI_API_SECRET)', res.status)
  }

  tokenCache = { token: json.access_token, expiresAt: Date.now() + (json.expires_in ?? 3600) * 1000 }
  return json.access_token
}

async function wompiRequest<T extends Record<string, unknown> = Record<string, unknown>>(
  method: 'GET' | 'POST',
  path: string,
  body?: unknown
): Promise<T> {
  const token = await getAccessToken()
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: 'no-store',
  }).catch((err) => {
    throw new PaymentError('No se pudo conectar con Wompi', undefined, String(err))
  })

  const raw = await res.text()
  let json: Record<string, unknown> = {}
  try {
    json = JSON.parse(raw) as Record<string, unknown>
  } catch {
    /* respuesta no JSON */
  }

  if (!res.ok) {
    if (res.status === 401) tokenCache = null
    throw new PaymentError(`Wompi respondió ${res.status}`, res.status, raw.slice(0, 300))
  }
  return json as T
}

export interface RecurringLink {
  id: string
  url: string
  /** false = enlace de pruebas (no cobra dinero real) */
  isProduction: boolean
}

/**
 * Crea un enlace de pago recurrente: el cliente lo abre, registra su tarjeta y Wompi le cobra
 * `amount` automáticamente el día `dayOfMonth` de cada mes (términos de Wompi §4: renovación
 * automática, reintentos cada 4 h el día pactado y el siguiente).
 */
export async function createRecurringLink(params: {
  name: string
  description: string
  amount: number
  dayOfMonth: number
}): Promise<RecurringLink> {
  const creds = getWompiCredentials()
  if (!creds) throw new PaymentError('Wompi no está configurado')

  const json = await wompiRequest('POST', '/EnlacePagoRecurrente', {
    diaDePago: params.dayOfMonth,
    nombre: params.name.slice(0, 500),
    idAplicativo: creds.appId,
    monto: params.amount,
    descripcionProducto: params.description.slice(0, 500),
  })

  if (json.idEnlace == null || !json.urlEnlace) {
    throw new PaymentError('Wompi no devolvió el enlace esperado', undefined, JSON.stringify(json).slice(0, 300))
  }

  return { id: String(json.idEnlace), url: String(json.urlEnlace), isProduction: json.estaProductivo === true }
}
