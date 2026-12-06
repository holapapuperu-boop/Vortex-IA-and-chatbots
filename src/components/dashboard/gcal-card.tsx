import { CalendarCheck } from 'lucide-react'
import { isGoogleConfigured, serviceAccountEmail } from '@/lib/gcal/service'
import { createAdminClient } from '@/lib/supabase/admin'
import { GoogleCalendarForms } from './gcal-forms'

/** Tarjeta de la ficha de un cliente: sincroniza las citas con su Google Calendar. */
export async function GoogleCalendarCard({ organizationId, calendarId, missingMigration }: { organizationId: string; calendarId: string | null; missingMigration: boolean }) {
  const configured = isGoogleConfigured()
  const email = serviceAccountEmail()
  let failed = 0
  if (!missingMigration && calendarId) {
    const { count } = await createAdminClient().from('appointments').select('id', { count: 'exact', head: true })
      .eq('organization_id', organizationId).not('google_sync_error', 'is', null)
    failed = count ?? 0
  }
  return (
    <div className="bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl p-4 space-y-3">
      <div className="flex items-center gap-2">
        <CalendarCheck className="w-4 h-4 text-[hsl(var(--brand))]" />
        <h2 className="font-semibold text-sm">Google Calendar</h2>
      </div>
      <p className="text-xs text-[hsl(var(--muted))]">Las citas que agenda el asistente aparecen en el calendario del negocio, y lo que el dueño ponga a mano ahí también bloquea horarios.</p>
      {missingMigration && <p className="text-xs p-2 rounded-lg bg-yellow-500/10 border border-yellow-500/20 text-yellow-300">Aplica la migración <code>020_google_calendar.sql</code> en Supabase.</p>}
      {!configured ? (
        <p className="text-xs p-2 rounded-lg bg-yellow-500/10 border border-yellow-500/20 text-yellow-300">Faltan las credenciales de Google en Vercel (<code>GOOGLE_SERVICE_ACCOUNT_JSON</code>). Guía: docs/DESPLIEGUE-VERCEL.md → “Google Calendar”.</p>
      ) : (
        <div className="text-xs space-y-1">
          <p className="font-medium">Pasos para el negocio:</p>
          <ol className="list-decimal pl-4 space-y-0.5 text-[hsl(var(--muted))]">
            <li>En Google Calendar → Configuración del calendario → “Compartir con personas específicas”.</li>
            <li>Agregar <code className="text-[hsl(var(--foreground))] break-all">{email}</code> con permiso “Hacer cambios en eventos”.</li>
            <li>Copiar el “ID del calendario” (en “Integrar el calendario”) y pegarlo abajo.</li>
          </ol>
        </div>
      )}
      {!missingMigration && <GoogleCalendarForms organizationId={organizationId} calendarId={calendarId} />}
      {failed > 0 && <p className="text-xs text-red-400">{failed} cita(s) no se pudieron enviar a Google. Pulsa “Probar conexión” para ver el motivo; se reintentan al cambiar de estado.</p>}
    </div>
  )
}
