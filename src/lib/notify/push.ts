import 'server-only'
import webpush from 'web-push'
import { createAdminClient } from '@/lib/supabase/admin'
import type { PushPayload } from './push-payload'

// Notificaciones push (Web Push, estándar abierto): llegan al navegador o al celular aunque la página esté cerrada.
// Necesitan un par de llaves VAPID (se generan con `npm run vapid`): VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY y VAPID_SUBJECT.
// Sin ellas el push simplemente no se manda; el resto de la app funciona igual.

export const vapidPublicKey = (): string | null => process.env.VAPID_PUBLIC_KEY?.trim() || null
export const isPushConfigured = (): boolean => !!(vapidPublicKey() && process.env.VAPID_PRIVATE_KEY?.trim())
const subject = () => process.env.VAPID_SUBJECT?.trim() || 'mailto:avisos@vortex.local'

export interface PushResult { sent: number; failed: number; removed: number }

interface Sub { id: string; endpoint: string; p256dh: string; auth: string }

/**
 * Manda la notificación a todos los dispositivos suscritos (opcionalmente solo de un usuario). Los dispositivos que ya no
 * existen (404/410: se desinstaló el navegador o se revocó el permiso) se borran solos. Nunca lanza.
 */
export async function sendPush(orgId: string, payload: PushPayload, only?: { userId: string }): Promise<PushResult> {
  const result: PushResult = { sent: 0, failed: 0, removed: 0 }
  try {
    if (!isPushConfigured()) return result
    const admin = createAdminClient()
    let q = admin.from('push_subscriptions').select('id, endpoint, p256dh, auth').eq('organization_id', orgId)
    if (only) q = q.eq('user_id', only.userId)
    const { data, error } = await q.limit(100)
    if (error) {
      console.error('[push] no se pudieron leer las suscripciones; ¿falta la migración 021?', error.message)
      return result
    }
    const subs = (data ?? []) as Sub[]
    if (subs.length === 0) return result

    webpush.setVapidDetails(subject(), vapidPublicKey()!, process.env.VAPID_PRIVATE_KEY!.trim())
    const body = JSON.stringify(payload)
    const gone: string[] = []
    const ok: string[] = []
    await Promise.all(
      subs.map(async (s) => {
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, { TTL: 60 * 60 * 12, urgency: 'high', timeout: 8_000 })
          ok.push(s.id)
          result.sent++
        } catch (err) {
          const code = (err as { statusCode?: number }).statusCode
          if (code === 404 || code === 410) gone.push(s.id)
          else {
            result.failed++
            console.error('[push] no se pudo enviar:', code ?? '', err instanceof Error ? err.message.slice(0, 120) : '')
          }
        }
      })
    )
    if (gone.length) {
      await admin.from('push_subscriptions').delete().in('id', gone)
      result.removed = gone.length
    }
    if (ok.length) await admin.from('push_subscriptions').update({ last_ok_at: new Date().toISOString() }).in('id', ok)
  } catch (err) {
    console.error('[push] error inesperado:', err instanceof Error ? err.message : err)
  }
  return result
}
