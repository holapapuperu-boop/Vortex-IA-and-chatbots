import 'server-only'
import { after } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { isEmailConfigured, sendEmail } from './email'
import type { UnattendedEvent } from './event'
import { isPushConfigured, sendPush } from './push'
import { buildUnattendedPush } from './push-payload'
import { cleanRecipients } from './recipients'
import { buildNotice } from './templates'
import { resolveRecipients } from './service'

const appUrl = () => (process.env.NEXT_PUBLIC_APP_URL?.trim() || 'http://localhost:3000').replace(/\/+$/, '')

async function log(orgId: string, conversationId: string, channel: 'email' | 'push', ok: boolean, recipients: number, error?: string) {
  const { error: e } = await createAdminClient().from('notification_log').insert({
    organization_id: orgId, conversation_id: conversationId, kind: 'unattended', channel, status: ok ? 'sent' : 'failed', recipients, error: error ? error.slice(0, 300) : null,
  })
  if (e) console.error('[avisos] no se pudo anotar en el historial:', e.message)
}

/**
 * Avisa al negocio (correo y push, cada uno por su lado) de un mensaje de WhatsApp que el asistente no pudo atender.
 * El control de "no más de uno cada 30 minutos" ya se hizo al reclamar (ver claimUnattended). Nunca lanza.
 */
export async function dispatchUnattended(e: UnattendedEvent): Promise<void> {
  try {
    const admin = createAdminClient()
    const { data: org } = await admin.from('organizations').select('name').eq('id', e.orgId).maybeSingle()
    if (!org) return

    const tasks: Promise<void>[] = []

    if (isEmailConfigured()) {
      tasks.push((async () => {
        const to = cleanRecipients(await resolveRecipients(e.orgId, admin))
        if (to.length === 0) return log(e.orgId, e.conversationId, 'email', false, 0, 'El negocio no tiene ningún correo para avisos.')
        const notice = buildNotice({
          kind: 'unattended', unattendedReason: e.reason, orgName: org.name, reason: null,
          customerTexts: e.customerText ? [e.customerText] : [], contact: e.contact ? { name: null, phone: e.contact, email: null } : null, appUrl: appUrl(),
        })
        const res = await sendEmail({ to, ...notice, idempotencyKey: `vx-unattended-${e.conversationId}-${Math.floor(Date.now() / 1_800_000)}` })
        await log(e.orgId, e.conversationId, 'email', res.ok, to.length, res.error)
      })())
    }

    if (isPushConfigured()) {
      tasks.push((async () => {
        const r = await sendPush(e.orgId, buildUnattendedPush(e, org.name))
        if (r.sent + r.failed > 0) await log(e.orgId, e.conversationId, 'push', r.sent > 0, r.sent, r.sent === 0 ? 'No se pudo entregar a ningún dispositivo' : undefined)
      })())
    }

    await Promise.all(tasks)
  } catch (err) {
    console.error('[avisos] error inesperado en aviso sin atender:', err instanceof Error ? err.message : err)
  }
}

/** Programa el aviso para DESPUÉS de responder (no hace esperar al cliente); fuera de una petición se ejecuta directo. */
export function scheduleUnattended(e: UnattendedEvent): void {
  try {
    after(() => dispatchUnattended(e))
  } catch {
    void dispatchUnattended(e)
  }
}
