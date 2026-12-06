'use server'

// Conexiones de WhatsApp por negocio y atención humana de una conversación. SOLO administradores de VORTEX
// (se verifica en el servidor en cada acción).
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createAdminClient } from '@/lib/supabase/admin'
import type { ActionResult } from '@/lib/auth/actions'
import { normalizePhone } from '@/lib/channels/address'
import { MAX_AFTER_HOURS_REPLY } from '@/lib/channels/after-hours'
import { createBaileysControl } from '@/lib/channels/baileys-control'
import { formatForWhatsApp } from '@/lib/channels/format'
import { adapterIdOf, getAdapter, PROVIDER_ADAPTER } from '@/lib/channels/registry'
import { sendViaProvider } from '@/lib/channels/service'
import { requirePlatformAdmin } from './require-admin'

const uuid = z.string().uuid()

const NOT_ADMIN = { success: false as const, error: 'Solo los administradores de VORTEX pueden hacer esto' }

/** La "línea" se guarda en el formato que usa cada proveedor para identificarla. */
function normalizeRouteKey(provider: string, raw: string): string | null {
  if (provider === 'meta') return /^\d{5,25}$/.test(raw.trim()) ? raw.trim() : null
  return normalizePhone(raw)
}

export async function saveConnectionAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  if (!(await requirePlatformAdmin())) return NOT_ADMIN
  const orgId = uuid.safeParse(formData.get('organization_id'))
  if (!orgId.success) return { success: false, error: 'Negocio inválido' }

  const provider = String(formData.get('provider') ?? '')
  const adapter = getAdapter(provider)
  if (!adapter) return { success: false, error: 'Elige un proveedor de la lista' }
  if (provider === 'baileys') return { success: false, error: 'WhatsApp por QR se conecta con el botón "Conectar con QR".' }
  const routeKey = normalizeRouteKey(provider, String(formData.get('route_key') ?? ''))
  if (!routeKey) return { success: false, error: adapter.routeKeyHelp }

  const assistantRaw = String(formData.get('assistant_id') ?? '')
  const assistantId = assistantRaw ? uuid.safeParse(assistantRaw) : null
  if (assistantId && !assistantId.success) return { success: false, error: 'Asistente inválido' }

  const admin = createAdminClient()
  if (assistantId?.success) {
    const { data: a } = await admin.from('assistants').select('id').eq('id', assistantId.data).eq('organization_id', orgId.data).maybeSingle()
    if (!a) return { success: false, error: 'Ese asistente no pertenece al negocio' }
  }

  const { error } = await admin.from('channel_connections').insert({
    organization_id: orgId.data,
    provider,
    route_key: routeKey,
    display_number: provider === 'meta' ? String(formData.get('display_number') ?? '').trim().slice(0, 30) || null : routeKey,
    assistant_id: assistantId?.success ? assistantId.data : null,
  })
  if (error) {
    if (error.code === '23505') return { success: false, error: 'Esa línea ya está conectada a un negocio. Cada línea solo puede atender a uno.' }
    if (error.code === '42P01') return { success: false, error: 'Falta aplicar la migración 015_channels.sql en Supabase.' }
    return { success: false, error: 'No se pudo guardar la conexión.' }
  }
  revalidatePath(`/dashboard/clients/${orgId.data}`)
  return { success: true }
}

const connectionTarget = z.object({ id: z.string().uuid(), organization_id: z.string().uuid() })

export async function setConnectionStatusAction(formData: FormData): Promise<void> {
  const t = connectionTarget.safeParse({ id: formData.get('id'), organization_id: formData.get('organization_id') })
  const status = formData.get('status') === 'paused' ? 'paused' : 'active'
  if (!t.success || !(await requirePlatformAdmin())) return
  await createAdminClient().from('channel_connections').update({ status }).eq('id', t.data.id).eq('organization_id', t.data.organization_id)
  revalidatePath(`/dashboard/clients/${t.data.organization_id}`)
}

export async function deleteConnectionAction(formData: FormData): Promise<void> {
  const t = connectionTarget.safeParse({ id: formData.get('id'), organization_id: formData.get('organization_id') })
  if (!t.success || !(await requirePlatformAdmin())) return
  const admin = createAdminClient()
  const { data: conn } = await admin.from('channel_connections').select('provider').eq('id', t.data.id).eq('organization_id', t.data.organization_id).maybeSingle()
  // Una línea de Baileys deja una sesión guardada (el teléfono sigue vinculado): se desvincula antes de quitarla
  if (conn?.provider === 'baileys') await createBaileysControl(process.env).logout(t.data.organization_id)
  await admin.from('channel_connections').delete().eq('id', t.data.id).eq('organization_id', t.data.organization_id)
  revalidatePath(`/dashboard/clients/${t.data.organization_id}`)
}

const convTarget = z.object({ conversation_id: z.string().uuid(), organization_id: z.string().uuid() })

/** Pausa o reanuda al asistente en UNA conversación (una persona la atiende / se la devuelve al asistente). */
export async function setBotPausedAction(formData: FormData): Promise<void> {
  const t = convTarget.safeParse({ conversation_id: formData.get('conversation_id'), organization_id: formData.get('organization_id') })
  if (!t.success || !(await requirePlatformAdmin())) return
  await createAdminClient()
    .from('conversations')
    .update({ bot_paused: formData.get('paused') === '1' })
    .eq('id', t.data.conversation_id)
    .eq('organization_id', t.data.organization_id)
  revalidatePath(`/dashboard/clients/${t.data.organization_id}/whatsapp`)
}

/**
 * Una persona le responde al cliente por WhatsApp desde el panel. Al intervenir, el asistente se pausa en esa conversación
 * para que no se pisen. Si el envío falla, no se guarda nada y se explica por qué.
 */
export async function humanReplyAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  if (!(await requirePlatformAdmin())) return NOT_ADMIN
  const t = convTarget.safeParse({ conversation_id: formData.get('conversation_id'), organization_id: formData.get('organization_id') })
  if (!t.success) return { success: false, error: 'Conversación inválida' }
  const text = formatForWhatsApp(String(formData.get('text') ?? '').trim())
  if (!text) return { success: false, error: 'Escribe el mensaje' }

  const admin = createAdminClient()
  const { data: conv } = await admin
    .from('conversations')
    .select('id, external_contact, channel, unattended_at')
    .eq('id', t.data.conversation_id)
    .eq('organization_id', t.data.organization_id)
    .maybeSingle()
  if (!conv || conv.channel !== 'whatsapp' || !conv.external_contact) return { success: false, error: 'Esta conversación no es de WhatsApp' }

  // Se responde por la línea del proveedor vigente del negocio (organizations.whatsapp_provider); si no tiene línea activa
  // con ese proveedor, por la primera línea activa que tenga.
  const { data: orgRow } = await admin.from('organizations').select('whatsapp_provider').eq('id', t.data.organization_id).maybeSingle()
  const { data: lines } = await admin
    .from('channel_connections')
    .select('provider, route_key')
    .eq('organization_id', t.data.organization_id)
    .eq('status', 'active')
    .order('created_at', { ascending: true })
  const wanted = adapterIdOf(orgRow?.whatsapp_provider)
  const conn = (lines ?? []).find((l) => l.provider === wanted) ?? (lines ?? [])[0]
  if (!conn) return { success: false, error: 'El negocio no tiene una línea de WhatsApp activa' }

  const res = await sendViaProvider(conn.provider, { routeKey: conn.route_key, to: conv.external_contact, text })
  if (!res.ok) return { success: false, error: res.error ?? 'No se pudo enviar' }

  await admin.from('messages').insert({
    conversation_id: conv.id,
    organization_id: t.data.organization_id,
    sender_type: 'assistant',
    content: text,
    ...(res.externalId ? { external_id: res.externalId } : {}),
    metadata: { human: true, delivered: true },
  })
  // Una persona ya respondió: deja de estar "sin atender" (y vuelve de pendiente a abierta si lo estaba por eso)
  await admin
    .from('conversations')
    .update({ bot_paused: true, ...(conv.unattended_at ? { unattended_at: null, unattended_reason: null, status: 'open' } : {}) })
    .eq('id', conv.id)
    .eq('organization_id', t.data.organization_id)
  revalidatePath(`/dashboard/clients/${t.data.organization_id}/whatsapp`)
  return { success: true }
}


// ============================================================
// WhatsApp por QR (Baileys): conectar, reconectar, desvincular, horario y proveedor vigente
// ============================================================

/** Abre la sesión de WhatsApp del negocio: crea la línea (una por negocio) y le pide al servidor de Baileys que muestre el QR. */
export async function connectBaileysAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  if (!(await requirePlatformAdmin())) return NOT_ADMIN
  const orgId = uuid.safeParse(formData.get('organization_id'))
  if (!orgId.success) return { success: false, error: 'Negocio inválido' }
  const id = orgId.data.toLowerCase()

  const admin = createAdminClient()
  const { data: existing, error: readError } = await admin.from('channel_connections').select('id').eq('organization_id', id).eq('provider', 'baileys').maybeSingle()
  if (readError) return { success: false, error: readError.code === '42703' || readError.code === '42P01' ? 'Falta aplicar la migración 016_whatsapp_baileys.sql en Supabase.' : 'No se pudo leer la conexión.' }
  if (!existing) {
    const { error } = await admin.from('channel_connections').insert({ organization_id: id, provider: 'baileys', route_key: id, display_number: null })
    if (error) return { success: false, error: error.code === '42703' ? 'Falta aplicar la migración 016_whatsapp_baileys.sql en Supabase.' : 'No se pudo crear la conexión.' }
  } else {
    await admin.from('channel_connections').update({ status: 'active' }).eq('id', existing.id)
  }
  await admin.from('organizations').update({ whatsapp_provider: 'baileys' }).eq('id', id)

  const r = await createBaileysControl(process.env).start(id)
  revalidatePath(`/dashboard/clients/${id}`)
  return r.ok ? { success: true } : { success: false, error: r.error }
}

export async function restartBaileysAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  if (!(await requirePlatformAdmin())) return NOT_ADMIN
  const orgId = uuid.safeParse(formData.get('organization_id'))
  if (!orgId.success) return { success: false, error: 'Negocio inválido' }
  const r = await createBaileysControl(process.env).restart(orgId.data)
  revalidatePath(`/dashboard/clients/${orgId.data}`)
  return r.ok ? { success: true } : { success: false, error: r.error }
}

/** Desvincula el WhatsApp del negocio (cierra la sesión y borra lo guardado). La línea sigue en el panel para volver a conectar. */
export async function logoutBaileysAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  if (!(await requirePlatformAdmin())) return NOT_ADMIN
  const orgId = uuid.safeParse(formData.get('organization_id'))
  if (!orgId.success) return { success: false, error: 'Negocio inválido' }
  const r = await createBaileysControl(process.env).logout(orgId.data)
  revalidatePath(`/dashboard/clients/${orgId.data}`)
  return r.ok ? { success: true } : { success: false, error: r.error }
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/
const validTimezone = (tz: string) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz })
    return true
  } catch {
    return false
  }
}

/** Horario en el que el asistente atiende por WhatsApp. Fuera de él los mensajes se guardan pero el asistente no contesta. */
export async function saveHoursAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  if (!(await requirePlatformAdmin())) return NOT_ADMIN
  const orgId = uuid.safeParse(formData.get('organization_id'))
  if (!orgId.success) return { success: false, error: 'Negocio inválido' }
  const from = String(formData.get('active_from') ?? '')
  const until = String(formData.get('active_until') ?? '')
  const timezone = String(formData.get('timezone') ?? 'America/El_Salvador').trim()
  if (!HHMM.test(from) || !HHMM.test(until)) return { success: false, error: 'Usa horas con formato HH:MM (por ejemplo 08:00)' }
  if (!validTimezone(timezone)) return { success: false, error: 'Zona horaria inválida' }
  const { error } = await createAdminClient()
    .from('channel_connections')
    .update({ active_from: from, active_until: until, timezone })
    .eq('organization_id', orgId.data)
    .eq('provider', 'baileys')
  if (error) return { success: false, error: 'No se pudo guardar el horario.' }
  revalidatePath(`/dashboard/clients/${orgId.data}`)
  return { success: true }
}

/** Qué proveedor de WhatsApp usa el negocio hoy (para cambiar a Twilio o la API oficial después, sin tocar el motor de IA). */
export async function setWhatsappProviderAction(formData: FormData): Promise<void> {
  const orgId = uuid.safeParse(formData.get('organization_id'))
  const provider = String(formData.get('whatsapp_provider') ?? '')
  if (!orgId.success || !Object.prototype.hasOwnProperty.call(PROVIDER_ADAPTER, provider) || !(await requirePlatformAdmin())) return
  await createAdminClient().from('organizations').update({ whatsapp_provider: provider }).eq('id', orgId.data)
  revalidatePath(`/dashboard/clients/${orgId.data}`)
}


/** Aviso automático al cliente cuando escribe fuera de horario: activarlo y el texto (vacío = el texto por defecto). */
export async function saveAfterHoursReplyAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  if (!(await requirePlatformAdmin())) return NOT_ADMIN
  const orgId = uuid.safeParse(formData.get('organization_id'))
  if (!orgId.success) return { success: false, error: 'Negocio inválido' }
  const text = String(formData.get('after_hours_reply') ?? '').replace(/\r\n/g, '\n').trim()
  if (text.length > MAX_AFTER_HOURS_REPLY) return { success: false, error: `El texto no puede pasar de ${MAX_AFTER_HOURS_REPLY} caracteres` }
  const { error } = await createAdminClient()
    .from('organizations')
    .update({ after_hours_reply_enabled: formData.get('after_hours_reply_enabled') === 'on', after_hours_reply: text || null })
    .eq('id', orgId.data)
  if (error) return { success: false, error: 'No se pudo guardar. ¿Está aplicada la migración 021?' }
  revalidatePath(`/dashboard/clients/${orgId.data}`)
  return { success: true }
}
