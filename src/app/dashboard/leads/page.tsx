import { redirect } from 'next/navigation'
import { Inbox, Mail, Phone } from 'lucide-react'
import { requirePlatformAdmin } from '@/lib/dashboard/require-admin'
import { createAdminClient } from '@/lib/supabase/admin'
import { isEmailConfigured, usingTestSender } from '@/lib/notify/email'

const REASON: Record<string, string> = {
  venta: 'Quiere comprar',
  cita: 'Quiere una cita',
  queja: 'Queja',
  consulta: 'Consulta',
  otra: 'Otro',
}
const STATUS: Record<string, string> = { new: 'Nueva', contacted: 'Contactada', closed: 'Cerrada' }

/** Vista de VORTEX: solicitudes de todos los negocios (solo lectura). La gestión la hace cada negocio en su portal. */
export default async function AdminLeadsPage() {
  // Verificación en el servidor además del layout
  if (!(await requirePlatformAdmin())) redirect('/portal')

  const admin = createAdminClient()
  const { data: leads, error } = await admin
    .from('leads')
    .select('id, organization_id, reason, name, phone, email, status, created_at')
    .order('created_at', { ascending: false })
    .limit(200)

  const orgIds = Array.from(new Set((leads ?? []).map((l) => l.organization_id)))
  const { data: orgs } = orgIds.length
    ? await admin.from('organizations').select('id, name').in('id', orgIds)
    : { data: [] as { id: string; name: string }[] }
  const orgName = new Map((orgs ?? []).map((o) => [o.id, o.name]))
  const pending = (leads ?? []).filter((l) => l.status === 'new').length

  // Estado de los avisos por correo y últimos envíos (si falta la migración 014, simplemente no hay historial)
  const { data: noticeLog, error: logError } = await admin
    .from('notification_log')
    .select('id, organization_id, kind, status, recipients, error, created_at')
    .order('created_at', { ascending: false })
    .limit(8)
  const logOrgIds = Array.from(new Set((noticeLog ?? []).map((n) => n.organization_id).filter((x) => !orgName.has(x))))
  if (logOrgIds.length) {
    const { data: more } = await admin.from('organizations').select('id, name').in('id', logOrgIds)
    for (const o of more ?? []) orgName.set(o.id, o.name)
  }
  const emailOn = isEmailConfigured()

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h1 className="text-2xl font-bold">Solicitudes de todos los negocios</h1>
        <p className="text-sm text-[hsl(var(--muted))] mt-1">
          Personas que pidieron hablar con alguien{pending > 0 ? ` · ${pending} sin atender` : ''}. Cada negocio las gestiona desde su portal.
        </p>
      </div>

      <div className="bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl p-4 space-y-2 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-semibold">Avisos por correo</h2>
          <span className={`text-xs px-2 py-0.5 rounded-full ${emailOn ? 'bg-green-500/10 text-green-400' : 'bg-yellow-500/10 text-yellow-300'}`}>
            {emailOn ? (usingTestSender() ? 'Modo de prueba' : 'Activos') : 'Sin configurar'}
          </span>
        </div>
        {!emailOn && <p className="text-xs text-[hsl(var(--muted))]">Falta <code>RESEND_API_KEY</code> en Vercel. Pasos en docs/DESPLIEGUE-VERCEL.md → “Avisos por correo”. Cada cliente tiene su tarjeta “Avisos de solicitudes”.</p>}
        {logError ? (
          <p className="text-xs text-yellow-300">Aplica la migración 014 (avisos) en Supabase para ver el historial.</p>
        ) : (noticeLog ?? []).length === 0 ? (
          <p className="text-xs text-[hsl(var(--muted))]">Todavía no se ha enviado ningún aviso.</p>
        ) : (
          <ul className="space-y-1 text-xs">
            {(noticeLog ?? []).map((n) => (
              <li key={n.id} className="flex flex-wrap gap-x-3">
                <span className={n.status === 'sent' ? 'text-green-400' : 'text-red-400'}>{n.status === 'sent' ? 'Enviado' : 'Falló'}</span>
                <span>{orgName.get(n.organization_id) ?? 'Negocio'}</span>
                <span className="text-[hsl(var(--muted))]">{n.kind === 'handoff' ? 'transferencia' : n.kind === 'lead_contact' ? 'datos de contacto' : 'prueba'} · {n.recipients} destinatario(s)</span>
                {n.error && <span className="text-red-400 break-words">{n.error}</span>}
                <span className="text-[hsl(var(--muted))] ml-auto">{new Date(n.created_at).toLocaleString('es-SV', { dateStyle: 'short', timeStyle: 'short' })}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-yellow-500/10 border border-yellow-500/20 text-xs text-yellow-300">
          Falta aplicar la migración 011 (solicitudes) en la base de datos.
        </div>
      )}

      {!error && (leads ?? []).length === 0 ? (
        <div className="bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl p-12 text-center">
          <Inbox className="w-10 h-10 mx-auto mb-3 opacity-30 text-[hsl(var(--muted))]" />
          <p className="font-medium">Aún no hay solicitudes</p>
        </div>
      ) : (
        <div className="space-y-2">
          {(leads ?? []).map((l) => (
            <div key={l.id} className="bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl p-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
              <span className="font-semibold">{orgName.get(l.organization_id) ?? 'Negocio'}</span>
              <span>{l.name ?? 'Sin nombre'}</span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-[hsl(var(--brand))]/10 text-[hsl(var(--brand))]">{REASON[l.reason] ?? 'Otro'}</span>
              <span className="text-xs text-[hsl(var(--muted))]">{STATUS[l.status] ?? l.status}</span>
              {l.phone && <span className="flex items-center gap-1 text-[hsl(var(--muted))]"><Phone className="w-3.5 h-3.5" />{l.phone}</span>}
              {l.email && <span className="flex items-center gap-1 text-[hsl(var(--muted))]"><Mail className="w-3.5 h-3.5" />{l.email}</span>}
              <span className="text-xs text-[hsl(var(--muted))] ml-auto">
                {new Date(l.created_at).toLocaleString('es-SV', { dateStyle: 'medium', timeStyle: 'short' })}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
