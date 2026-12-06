import { Bell } from 'lucide-react'
import { isEmailConfigured, usingTestSender } from '@/lib/notify/email'
import { resolveRecipients } from '@/lib/notify/service'
import { saveNotifySettingsAction } from '@/lib/dashboard/notify-actions'
import { TestNoticeButton } from './test-notice-button'

/** Tarjeta de la página de un cliente: a quién se avisa cuando alguien pide hablar con una persona. */
export async function NotifyCard({ organizationId, contactEmail, notifyLeads }: {
  organizationId: string
  contactEmail: string | null
  /** undefined = la migración 014 aún no se aplicó */
  notifyLeads: boolean | undefined
}) {
  const recipients = await resolveRecipients(organizationId).catch(() => [] as string[])
  const configured = isEmailConfigured()
  const missingMigration = notifyLeads === undefined
  const on = notifyLeads ?? true

  return (
    <div className="bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl p-4 space-y-3">
      <div className="flex items-center gap-2">
        <Bell className="w-4 h-4 text-[hsl(var(--brand))]" />
        <h2 className="font-semibold text-sm">Avisos de solicitudes</h2>
      </div>
      <p className="text-xs text-[hsl(var(--muted))]">
        Cuando un cliente pide hablar con una persona, le llega un correo al negocio con lo que pidió y sus datos (sin repetir).
      </p>

      {missingMigration && (
        <p className="text-xs p-2 rounded-lg bg-yellow-500/10 border border-yellow-500/20 text-yellow-300">
          Aplica la migración <code>014_notifications.sql</code> en Supabase para activar los avisos.
        </p>
      )}
      {!configured && (
        <p className="text-xs p-2 rounded-lg bg-yellow-500/10 border border-yellow-500/20 text-yellow-300">
          El envío de correos aún no está configurado: falta <code>RESEND_API_KEY</code> en Vercel (guía en docs/DESPLIEGUE-VERCEL.md → “Avisos por correo”).
        </p>
      )}
      {configured && usingTestSender() && (
        <p className="text-xs p-2 rounded-lg bg-yellow-500/10 border border-yellow-500/20 text-yellow-300">
          Modo de prueba: sin <code>NOTIFY_FROM_EMAIL</code> los correos solo llegan al dueño de la cuenta de Resend.
        </p>
      )}

      <div className="text-xs">
        <p className="text-[hsl(var(--muted))] mb-1">Se avisa a:</p>
        {recipients.length === 0
          ? <p className="text-red-400">Nadie todavía: agrega un correo de avisos o invita a un dueño/gerente.</p>
          : <ul className="space-y-0.5">{recipients.map((r) => <li key={r}>{r}</li>)}</ul>}
      </div>

      <form action={saveNotifySettingsAction} className="space-y-2">
        <input type="hidden" name="organization_id" value={organizationId} />
        <label className="block text-xs">Correo de avisos del negocio (opcional)
          <input
            name="contact_email" type="email" defaultValue={contactEmail ?? ''} maxLength={200} placeholder="ventas@negocio.com"
            className="w-full mt-1 px-2.5 py-1.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--surface-raised))] text-sm"
          />
        </label>
        <label className="flex items-center gap-2 text-xs">
          <input type="checkbox" name="notify_leads" defaultChecked={on} /> Avisos activados
        </label>
        <button className="px-3 py-1.5 rounded-lg bg-[hsl(var(--brand))] text-white text-xs font-medium hover:opacity-90">Guardar</button>
      </form>

      <TestNoticeButton organizationId={organizationId} />
    </div>
  )
}
