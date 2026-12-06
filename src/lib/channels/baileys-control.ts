// Control del servidor de Baileys desde el panel de administración (abrir sesión / ver QR / reconectar / desvincular).
// Solo se llama desde código de servidor ya autenticado como administrador de VORTEX. Sin dependencias de Next: se puede probar.
import type { Env } from './types'

export type SessionState = 'none' | 'connecting' | 'qr' | 'connected' | 'reconnecting' | 'disconnected' | 'banned' | 'replaced' | 'qr_expired' | 'failed'

export interface SessionStatus {
  state: SessionState
  /** Imagen PNG del QR (data URL) mientras se espera el escaneo; null en cualquier otro estado */
  qrPng: string | null
  /** Número de WhatsApp conectado (+503…) */
  user: string | null
}

export type ControlResult<T> = { ok: true; data: T } | { ok: false; error: string }

const ORG_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const STATES: SessionState[] = ['none', 'connecting', 'qr', 'connected', 'reconnecting', 'disconnected', 'banned', 'replaced', 'qr_expired', 'failed']

function baseUrl(env: Env): string | null {
  const raw = env.BAILEYS_SERVER_URL?.trim().replace(/\/+$/, '')
  if (!raw) return null
  try {
    const u = new URL(raw)
    const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1'
    return u.protocol === 'https:' || (u.protocol === 'http:' && local) ? raw : null
  } catch {
    return null
  }
}

async function call<T>(env: Env, method: 'GET' | 'POST', path: string, body: unknown, fetchImpl: typeof fetch, parse: (j: Record<string, unknown>) => T): Promise<ControlResult<T>> {
  const base = baseUrl(env)
  const secret = env.VORTEX_INTERNAL_SECRET?.trim()
  if (!base || !secret) return { ok: false, error: 'Faltan VORTEX_INTERNAL_SECRET y BAILEYS_SERVER_URL en Vercel.' }
  try {
    const res = await fetchImpl(`${base}${path}`, {
      method,
      headers: { Authorization: `Bearer ${secret}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(15_000),
      cache: 'no-store',
    })
    if (res.status === 401) return { ok: false, error: 'El servidor de Baileys rechazó el secreto: VORTEX_INTERNAL_SECRET no coincide con el de Vercel.' }
    if (!res.ok) return { ok: false, error: `El servidor de Baileys respondió ${res.status}.` }
    const j = (await res.json().catch(() => ({}))) as Record<string, unknown>
    return { ok: true, data: parse(j) }
  } catch (err) {
    return { ok: false, error: err instanceof Error && err.name === 'TimeoutError' ? 'El servidor de Baileys tardó demasiado en responder.' : 'No se pudo conectar con el servidor de Baileys (¿está encendido?).' }
  }
}

function toStatus(j: Record<string, unknown>): SessionStatus {
  const state = STATES.includes(j.state as SessionState) ? (j.state as SessionState) : 'none'
  const qr = typeof j.qrPng === 'string' && j.qrPng.startsWith('data:image/png;base64,') ? j.qrPng : null
  return { state, qrPng: qr, user: typeof j.user === 'string' ? j.user : null }
}

export function createBaileysControl(env: Env, fetchImpl: typeof fetch = fetch) {
  const id = (orgId: string) => (ORG_ID.test(orgId) ? orgId.toLowerCase() : null)
  const invalid = <T,>(): ControlResult<T> => ({ ok: false, error: 'Negocio inválido' })
  return {
    /** Abre la sesión del negocio (muestra QR si todavía no está vinculada). */
    start(orgId: string) {
      const o = id(orgId)
      return o ? call(env, 'POST', '/api/whatsapp/sessions', { organization_id: o }, fetchImpl, toStatus) : Promise.resolve(invalid<SessionStatus>())
    },
    status(orgId: string) {
      const o = id(orgId)
      return o ? call(env, 'GET', `/api/whatsapp/sessions/${o}`, null, fetchImpl, toStatus) : Promise.resolve(invalid<SessionStatus>())
    },
    restart(orgId: string) {
      const o = id(orgId)
      return o ? call(env, 'POST', `/api/whatsapp/sessions/${o}/restart`, null, fetchImpl, toStatus) : Promise.resolve(invalid<SessionStatus>())
    },
    logout(orgId: string) {
      const o = id(orgId)
      return o ? call(env, 'POST', `/api/whatsapp/sessions/${o}/logout`, null, fetchImpl, () => true as const) : Promise.resolve(invalid<true>())
    },
  }
}
