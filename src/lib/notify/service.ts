import 'server-only'
import { after } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { isEmailConfigured, sendEmail } from './email'
import type { NotifyEvent } from './event'
import { cleanRecipients } from './recipients'
import { buildNotice, type NoticeKind } from './templates'

export type { NotifyEvent }

type Admin = ReturnType<typeof createAdminClient>

const appUrl = () => (process.env.NEXT_PUBLIC_APP_URL?.trim() || 'http://localhost:3000').replace(/\/+$/, '')

/** Correos a los que se avisa: el correo de avisos del negocio + dueños y gerentes activos. */
export async function resolveRecipients(orgId: string, admin: Admin = createAdminClient()): Promise<string[]> {
  const [{ data: org }, { data: members }] = await Promise.all([
    admin.from('organizations').select('contact_email').eq('id', orgId).maybeSingle(),
    admin.from('organization_members').select('user_id').eq('organization_id', orgId).eq('status', 'active').in('role', ['owner', 'manager']),
  ])
  const ids = (members ?? []).map((m) => m.user_id).filter((x): x is string => !!x)
  const { data: profiles } = ids.length ? await admin.from('profiles').select('email').in('id', ids) : { data: [] as { email: string }[] }
  return cleanRecipients([org?.contact_email, ...(profiles ?? []).map((p) => p.email)])
}

async function log(admin: Admin, p: { orgId: string; conversationId: string | null; kind: NoticeKind; ok: boolean; recipients: number; error?: string }) {
  const { error } = await admin.from('notification_log').insert({
    organization_id: p.orgId,
    conversation_id: p.conversationId,
    kind: p.kind,
    status: p.ok ? 'sent' : 'failed',
    recipients: p.recipients,
    error: p.error ? p.error.slice(0, 300) : null,
  })
  if (error) console.error('[avisos] no se pudo anotar en el historial:', error.message)
}

/** Qué marca se reclama: la de la transferencia (en la conversación) o la de los datos de contacto (en la solicitud). */
type Mark = 'handoff' | 'lead'

/**
 * Reclama el derecho de avisar: un UPDATE ... WHERE marca IS NULL que solo tiene éxito UNA vez.
 * Si la migración 014 no está aplicada devuelve null (no se puede garantizar "una sola vez": mejor no avisar que avisar de más).
 */
async function claim(admin: Admin, mark: Mark, conversationId: string, orgId: string): Promise<boolean | null> {
  const now = new Date().toISOString()
  const { data, error } =
    mark === 'handoff'
      ? await admin.from('conversations').update({ handoff_notified_at: now }).eq('id', conversationId).eq('organization_id', orgId).is('handoff_notified_at', null).select('id')
      : await admin.from('leads').update({ notified_at: now }).eq('conversation_id', conversationId).eq('organization_id', orgId).is('notified_at', null).select('id')
  if (error) {
    console.error(`[avisos] no se pudo reclamar (${mark}); ¿falta la migración 014?`, error.message)
    return null
  }
  return (data?.length ?? 0) > 0
}

async function release(admin: Admin, mark: Mark, conversationId: string, orgId: string) {
  if (mark === 'handoff') await admin.from('conversations').update({ handoff_notified_at: null }).eq('id', conversationId).eq('organization_id', orgId)
  else await admin.from('leads').update({ notified_at: null }).eq('conversation_id', conversationId).eq('organization_id', orgId)
}

async function lastCustomerTexts(admin: Admin, conversationId: string, orgId: string): Promise<string[]> {
  const { data } = await admin.from('messages').select('content').eq('conversation_id', conversationId).eq('organization_id', orgId)
    .eq('sender_type', 'user').order('created_at', { ascending: false }).limit(3)
  return (data ?? []).map((m) => m.content).reverse()
}

/**
 * Manda (como máximo) un aviso por evento. Nunca lanza: un fallo de correo no puede afectar al chat.
 *  - handoff: se avisa la primera vez que la conversación se transfiere (con los datos de contacto si ya los dio).
 *  - lead: se avisa la primera vez que hay datos de contacto, salvo que el aviso de la transferencia ya los llevara.
 */
export async function dispatchNotice(e: NotifyEvent): Promise<void> {
  try {
    if (!isEmailConfigured()) return
    const admin = createAdminClient()

    const { data: org, error: orgErr } = await admin.from('organizations').select('name, notify_leads').eq('id', e.orgId).maybeSingle()
    if (orgErr || !org) {
      if (orgErr) console.error('[avisos] no se pudo leer el negocio; ¿falta la migración 014?', orgErr.message)
      return
    }
    if (!org.notify_leads) return

    const hasContact = !!(e.contact && (e.contact.phone || e.contact.email))
    // Qué aviso toca mandar (y qué marca reclamar para no repetirlo)
    let kind: NoticeKind
    let claimed: Mark | 'none'
    let alsoMarkLead = false

    if (e.kind === 'appointment') {
      // La reserva ya es de una sola vez (vx_book_appointment): no hace falta reclamar marca.
      kind = 'appointment'
      claimed = 'none'
    } else if (e.kind === 'handoff') {
      const got = await claim(admin, 'handoff', e.conversationId, e.orgId)
      if (got) {
        kind = 'handoff'
        claimed = 'handoff'
        alsoMarkLead = hasContact // el aviso ya lleva los datos: no mandar otro por lo mismo
      } else if (got === false && hasContact) {
        const lead = await claim(admin, 'lead', e.conversationId, e.orgId)
        if (!lead) return
        kind = 'lead_contact'
        claimed = 'lead'
      } else return
    } else {
      if (!hasContact) return
      const lead = await claim(admin, 'lead', e.conversationId, e.orgId)
      if (!lead) return
      kind = 'lead_contact'
      claimed = 'lead'
    }

    const to = await resolveRecipients(e.orgId, admin)
    if (to.length === 0) {
      if (claimed !== 'none') await release(admin, claimed, e.conversationId, e.orgId)
      await log(admin, { orgId: e.orgId, conversationId: e.conversationId, kind, ok: false, recipients: 0, error: 'El negocio no tiene ningún correo para avisos (agrega un correo de avisos o un miembro dueño/gerente).' })
      return
    }

    const notice = buildNotice({
      kind,
      orgName: org.name,
      reason: e.reason,
      customerTexts: await lastCustomerTexts(admin, e.conversationId, e.orgId),
      contact: e.contact,
      appointment: e.appointment,
      appUrl: appUrl(),
    })
    const res = await sendEmail({ to, ...notice, idempotencyKey: `vx-${kind}-${e.conversationId}${e.appointment ? '-' + e.appointment.when.replace(/\W+/g, '') : ''}` })

    if (res.ok) {
      if (alsoMarkLead) await claim(admin, 'lead', e.conversationId, e.orgId)
    } else {
      // Se devuelve la marca para que el siguiente evento de esta conversación reintente
      if (claimed !== 'none') await release(admin, claimed, e.conversationId, e.orgId)
    }
    await log(admin, { orgId: e.orgId, conversationId: e.conversationId, kind, ok: res.ok, recipients: to.length, error: res.error })
  } catch (err) {
    console.error('[avisos] error inesperado:', err instanceof Error ? err.message : err)
  }
}

/**
 * Programa el aviso para DESPUÉS de responderle al cliente (no lo hace esperar). Si se llama fuera de una petición
 * (scripts, pruebas) se ejecuta directo.
 */
export function scheduleNotice(e: NotifyEvent): void {
  try {
    after(() => dispatchNotice(e))
  } catch {
    void dispatchNotice(e)
  }
}

/** Aviso de prueba para verificar que el correo llega. Devuelve el resultado para mostrarlo al administrador. */
export async function sendTestNotice(orgId: string): Promise<{ ok: boolean; error?: string; to: number }> {
  if (!isEmailConfigured()) return { ok: false, to: 0, error: 'Falta RESEND_API_KEY en Vercel. Mira docs/DESPLIEGUE-VERCEL.md → "Avisos por correo".' }
  const admin = createAdminClient()
  const { data: org } = await admin.from('organizations').select('name').eq('id', orgId).maybeSingle()
  if (!org) return { ok: false, to: 0, error: 'Negocio no encontrado' }
  const to = await resolveRecipients(orgId, admin)
  if (to.length === 0) return { ok: false, to: 0, error: 'Este negocio no tiene correo de avisos ni miembros dueño/gerente.' }
  const res = await sendEmail({ to, ...buildNotice({ kind: 'test', orgName: org.name, reason: null, customerTexts: [], contact: null, appUrl: appUrl() }) })
  await log(admin, { orgId, conversationId: null, kind: 'test', ok: res.ok, recipients: to.length, error: res.error })
  return { ok: res.ok, error: res.error, to: to.length }
}
