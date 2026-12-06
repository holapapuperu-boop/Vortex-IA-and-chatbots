import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { LOCK_MS, MEDIA_BUCKET, decideRetry, isOwnPath, type InboxTurnRow } from './turns'

// Acceso a la cola persistente de WhatsApp (whatsapp_inbox) con la clave de servicio. Cada consulta filtra por el negocio.
// Un turno lo atiende un solo proceso a la vez: se "reclama" con un UPDATE atómico condicionado al estado.

const COLUMNS = 'organization_id, wa_message_id, remote_jid, phone, push_name, wa_timestamp, items, outside_hours, created_at, attempts'

export interface ClaimedTurn {
  rows: InboxTurnRow[]
  attempts: number
}

export async function claimTurn(orgId: string, turnId: string): Promise<ClaimedTurn | null> {
  const admin = createAdminClient()
  const now = new Date()
  const nowIso = now.toISOString()
  // Atómico: solo uno gana. Reclamable = en cola y ya toca, o "procesando" con el candado vencido (el intento anterior se cayó)
  const { data, error } = await admin
    .from('whatsapp_inbox')
    .update({ status: 'processing', locked_until: new Date(now.getTime() + LOCK_MS).toISOString(), updated_at: nowIso })
    .eq('organization_id', orgId)
    .eq('turn_id', turnId)
    .or(`and(status.eq.queued,next_attempt_at.lte.${nowIso}),and(status.eq.processing,locked_until.lt.${nowIso})`)
    .select(COLUMNS)
  if (error) throw new Error(`No se pudo reclamar el turno: ${error.message}`)
  if (!data || data.length === 0) return null
  const attempts = Math.max(...data.map((r) => Number(r.attempts ?? 0))) + 1
  await admin.from('whatsapp_inbox').update({ attempts }).eq('organization_id', orgId).eq('turn_id', turnId)
  const rows = data.map((r) => ({ ...r, wa_timestamp: Number(r.wa_timestamp) })) as unknown as InboxTurnRow[]
  return { rows, attempts }
}

/** Turno atendido: se vacían los mensajes (ya están en el historial de la conversación) y se borran sus archivos de Storage. */
export async function completeTurn(orgId: string, turnId: string, rows: InboxTurnRow[]): Promise<void> {
  const admin = createAdminClient()
  const { error } = await admin
    .from('whatsapp_inbox')
    .update({ status: 'done', items: [], locked_until: null, last_error: null, updated_at: new Date().toISOString() })
    .eq('organization_id', orgId)
    .eq('turn_id', turnId)
  if (error) console.error('[whatsapp] no se pudo cerrar el turno:', error.message)
  await removeFiles(orgId, rows)
}

/** El intento falló: se reprograma con espera creciente, o se da por fallido si ya no vale la pena. Devuelve qué se decidió. */
export async function failTurn(orgId: string, turnId: string, rows: InboxTurnRow[], attempts: number, reason: string): Promise<'retry' | 'failed'> {
  const admin = createAdminClient()
  const firstCreated = Math.min(...rows.map((r) => Date.parse(r.created_at)))
  const decision = decideRetry(attempts, firstCreated, Date.now())
  const base = { locked_until: null, last_error: reason.slice(0, 300), updated_at: new Date().toISOString() }
  const patch =
    decision.action === 'retry'
      ? { ...base, status: 'queued', next_attempt_at: new Date(Date.now() + decision.delayMs).toISOString() }
      : { ...base, status: 'failed', last_error: `${decision.reason}: ${reason}`.slice(0, 300) }
  const { error } = await admin.from('whatsapp_inbox').update(patch).eq('organization_id', orgId).eq('turn_id', turnId)
  if (error) console.error('[whatsapp] no se pudo reprogramar el turno:', error.message)
  if (decision.action === 'fail') await removeFiles(orgId, rows)
  return decision.action === 'retry' ? 'retry' : 'failed'
}

export async function downloadMedia(orgId: string, path: string): Promise<Buffer | null> {
  // Defensa en profundidad: aunque la fila dijera otra cosa, solo se baja de la carpeta del propio negocio
  if (!isOwnPath(orgId, path)) return null
  const { data, error } = await createAdminClient().storage.from(MEDIA_BUCKET).download(path)
  if (error || !data) return null
  return Buffer.from(await data.arrayBuffer())
}

async function removeFiles(orgId: string, rows: InboxTurnRow[]): Promise<void> {
  const paths = rows
    .flatMap((r) => (Array.isArray(r.items) ? (r.items as { storage_path?: unknown }[]) : []))
    .map((i) => i.storage_path)
    .filter((p): p is string => isOwnPath(orgId, p))
  if (paths.length === 0) return
  const { error } = await createAdminClient().storage.from(MEDIA_BUCKET).remove(paths)
  if (error) console.error('[whatsapp] no se pudieron borrar archivos de Storage:', error.message)
}
