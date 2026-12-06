// "Estado de la instalación": qué credenciales y migraciones faltan. Puro: recibe el entorno y el resultado de las pruebas a la base.
import { readServiceAccount } from '../gcal/credentials'

export type Level = 'required' | 'optional'
export type Status = 'ok' | 'missing' | 'unknown'

export interface EnvCheck { id: string; label: string; level: Level; where: string; why: string; ok: boolean }

const has = (env: Record<string, string | undefined>, ...names: string[]) => names.every((n) => !!env[n]?.trim())

/** Nunca devuelve valores: solo si están o no. */
export function checkEnv(env: Record<string, string | undefined>): EnvCheck[] {
  const v = 'Vercel → Settings → Environment Variables'
  return [
    { id: 'supabase', label: 'Supabase (URL, clave pública y clave de servicio)', level: 'required', where: v, why: 'Sin esto la app no funciona', ok: has(env, 'NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY') },
    { id: 'app_url', label: 'NEXT_PUBLIC_APP_URL (dirección pública de la app)', level: 'required', where: v, why: 'Los enlaces de los correos e invitaciones salen de aquí', ok: has(env, 'NEXT_PUBLIC_APP_URL') },
    { id: 'gemini', label: 'GEMINI_API_KEY', level: 'required', where: v, why: 'Es la clave de la IA: sin ella los asistentes no responden', ok: has(env, 'GEMINI_API_KEY') },
    { id: 'resend', label: 'RESEND_API_KEY (+ NOTIFY_FROM_EMAIL)', level: 'optional', where: v, why: 'Avisos por correo al negocio (transferencias, solicitudes y citas)', ok: has(env, 'RESEND_API_KEY') },
    { id: 'baileys', label: 'WhatsApp por QR / Baileys (VORTEX_INTERNAL_SECRET de 32+ caracteres y BAILEYS_SERVER_URL)', level: 'optional', where: `${v} (y el mismo secreto en el servidor de Baileys)`, why: 'Conectar WhatsApp escaneando un QR (servidor aparte: docs/WHATSAPP-BAILEYS.md)', ok: (env.VORTEX_INTERNAL_SECRET?.trim().length ?? 0) >= 32 && has(env, 'BAILEYS_SERVER_URL') },
    { id: 'push', label: 'Notificaciones push (VAPID_PUBLIC_KEY y VAPID_PRIVATE_KEY)', level: 'optional', where: v, why: 'Avisar al negocio en el celular o la PC cuando un cliente escribe y nadie lo atiende (genera las llaves con npm run vapid)', ok: has(env, 'VAPID_PUBLIC_KEY') && has(env, 'VAPID_PRIVATE_KEY') },
    { id: 'google', label: 'Google Calendar (GOOGLE_SERVICE_ACCOUNT_JSON)', level: 'optional', where: v, why: 'Citas en el calendario del negocio', ok: readServiceAccount(env) !== null },
    { id: 'wompi', label: 'Wompi (WOMPI_APP_ID y WOMPI_API_SECRET)', level: 'optional', where: v, why: 'Cobros con tarjeta', ok: has(env, 'WOMPI_APP_ID', 'WOMPI_API_SECRET') },
  ]
}

export interface MigrationProbe { id: string; label: string; level: Level; table: string; column?: string; note?: string }

export const MIGRATION_PROBES: MigrationProbe[] = [
  { id: '007', label: 'Niveles de plan y versiones de asistente', level: 'optional', table: 'plans', column: 'tier' },
  { id: '010', label: 'Conocimiento avanzado (catálogo, documentos)', level: 'required', table: 'catalog_items' },
  { id: '011', label: 'Solicitudes de clientes (leads)', level: 'required', table: 'leads' },
  { id: '012', label: 'Preguntas sin respuesta', level: 'required', table: 'unanswered_questions' },
  { id: '013', label: 'Mejora automática del catálogo', level: 'required', table: 'catalog_items', column: 'review_status' },
  { id: '014', label: 'Avisos por correo', level: 'required', table: 'notification_log' },
  { id: '015', label: 'Canal de WhatsApp (puente)', level: 'required', table: 'channel_connections' },
  { id: '016', label: 'WhatsApp con Baileys: sesión, estado y horario', level: 'optional', table: 'whatsapp_sessions', note: 'Solo si usarás WhatsApp por QR (Baileys)' },
  { id: '017', label: 'WhatsApp con Baileys: cola persistente y archivos', level: 'optional', table: 'whatsapp_outbox', note: 'Solo si usarás WhatsApp por QR (Baileys)' },
  { id: '018', label: 'Constructor guiado (poder reabrir asistentes)', level: 'optional', table: 'assistants', column: 'builder_config' },
  { id: '019', label: 'Citas del asistente', level: 'optional', table: 'organizations', column: 'booking_settings' },
  { id: '020', label: 'Google Calendar', level: 'optional', table: 'organizations', column: 'google_calendar_id' },
  { id: '021', label: 'Mensajes sin atender: aviso al cliente, correo y push', level: 'optional', table: 'push_subscriptions' },
]

/** Interpreta el error de una consulta de prueba: tabla/columna inexistente = falta la migración; otro error = no se sabe. */
export function probeStatus(error: { code?: string; message?: string } | null): Status {
  if (!error) return 'ok'
  const c = error.code ?? ''
  if (c === '42P01' || c === '42703' || c === 'PGRST204' || c === 'PGRST205' || c === 'PGRST200') return 'missing'
  if (/does not exist|could not find/i.test(error.message ?? '')) return 'missing'
  return 'unknown'
}

export interface SetupSummary { requiredMissing: number; optionalMissing: number }

export function summarize(env: EnvCheck[], migrations: { level: Level; status: Status }[]): SetupSummary {
  const all = [...env.map((e) => ({ level: e.level, bad: !e.ok })), ...migrations.map((m) => ({ level: m.level, bad: m.status === 'missing' }))]
  return {
    requiredMissing: all.filter((x) => x.level === 'required' && x.bad).length,
    optionalMissing: all.filter((x) => x.level === 'optional' && x.bad).length,
  }
}
