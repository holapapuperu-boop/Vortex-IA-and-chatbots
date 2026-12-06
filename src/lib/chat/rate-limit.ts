/**
 * Limitador de ritmo de ventana fija, en memoria.
 *
 * Limitación conocida: en Vercel cada instancia serverless tiene su propia memoria, así que el
 * límite es "por instancia" y sirve como freno básico contra ráfagas. Los topes duros de costo son
 * la cuota mensual del plan y el máximo de mensajes por conversación (ambos en base de datos).
 * Cuando el tráfico lo justifique, se reemplaza por un contador compartido (p. ej. Redis/Upstash).
 */
export interface RateLimitResult {
  allowed: boolean
  retryAfterSec: number
}

export interface RateLimiter {
  check(key: string, now?: number): RateLimitResult
}

const MAX_TRACKED_KEYS = 5_000

export function createRateLimiter(opts: { limit: number; windowMs: number }): RateLimiter {
  const hits = new Map<string, { count: number; resetAt: number }>()

  function purge(now: number) {
    for (const [key, entry] of hits) {
      if (entry.resetAt <= now) hits.delete(key)
    }
    // Si aun así hay demasiadas llaves (ataque con muchas IPs), se descartan las más antiguas.
    if (hits.size > MAX_TRACKED_KEYS) {
      const overflow = hits.size - MAX_TRACKED_KEYS
      let i = 0
      for (const key of hits.keys()) {
        hits.delete(key)
        if (++i >= overflow) break
      }
    }
  }

  return {
    check(key, now = Date.now()) {
      if (hits.size > MAX_TRACKED_KEYS) purge(now)

      const entry = hits.get(key)
      if (!entry || entry.resetAt <= now) {
        hits.set(key, { count: 1, resetAt: now + opts.windowMs })
        return { allowed: true, retryAfterSec: 0 }
      }
      if (entry.count >= opts.limit) {
        return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) }
      }
      entry.count += 1
      return { allowed: true, retryAfterSec: 0 }
    },
  }
}
