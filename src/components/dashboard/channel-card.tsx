import Link from 'next/link'
import { MessageCircle } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { getAdapter, listAdapters } from '@/lib/channels/registry'
import { webhookUrl } from '@/lib/channels/service'
import { deleteConnectionAction, setConnectionStatusAction } from '@/lib/dashboard/channel-actions'
import { PushToggle } from '@/components/notify/push-toggle'
import { AfterHoursForm } from './after-hours-form'
import { BaileysPanel } from './baileys-panel'
import { ConnectForm } from './channel-forms'

const warn = 'text-xs p-2 rounded-lg bg-yellow-500/10 border border-yellow-500/20 text-yellow-300'

/** Tarjeta de la página de un cliente: línea(s) de WhatsApp conectadas, proveedor, estado y enlace a las conversaciones. */
export async function ChannelCard({ organizationId, assistants }: { organizationId: string; assistants: { id: string; name: string }[] }) {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('channel_connections')
    .select('id, provider, route_key, display_number, status, last_inbound_at, last_error, assistant_id, wa_state, wa_attempts, wa_next_retry_at, active_from, active_until, timezone')
    .eq('organization_id', organizationId)
    .order('created_at', { ascending: true })
  const missingMigration = !!error
  // Ajustes del aviso fuera de horario (migración 021): si faltan, el formulario no se muestra
  const { data: orgSettings, error: settingsErr } = await supabase.from('organizations').select('after_hours_reply_enabled, after_hours_reply').eq('id', organizationId).maybeSingle()
  const baileys = (data ?? []).find((c) => c.provider === 'baileys')
  // Baileys se maneja con su propio panel (QR); las demás líneas se conectan escribiendo su número
  const connections = (data ?? []).filter((c) => c.provider !== 'baileys')
  const adapters = listAdapters().filter((a) => a.id !== 'baileys')
  const baileysReady = getAdapter('baileys')?.isConfigured(process.env) ?? false

  return (
    <div className="bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl p-4 space-y-3">
      <div className="flex items-center gap-2">
        <MessageCircle className="w-4 h-4 text-[hsl(var(--brand))]" />
        <h2 className="font-semibold text-sm">WhatsApp</h2>
      </div>
      <p className="text-xs text-[hsl(var(--muted))]">
        El mismo asistente atiende por WhatsApp. Por ahora el primer proveedor es WhatsApp por QR (Baileys); Twilio o la API oficial de Meta se pueden conectar después sin tocar nada más.
      </p>

      {missingMigration && <p className={warn}>Aplica la migración <code>015_channels.sql</code> en Supabase para activar WhatsApp.</p>}

      {!missingMigration && !baileysReady && <p className={warn}>Faltan variables en Vercel para WhatsApp por QR: <code>{['VORTEX_INTERNAL_SECRET', 'BAILEYS_SERVER_URL'].filter((k) => !process.env[k]?.trim()).join(', ') || 'revisa que BAILEYS_SERVER_URL sea https y el secreto tenga 32+ caracteres'}</code></p>}

      {!missingMigration && (
        <BaileysPanel
          organizationId={organizationId}
          initialData={{
            state: baileys?.wa_state ?? null,
            attempts: baileys?.wa_attempts ?? 0,
            nextRetryAt: baileys?.wa_next_retry_at ?? null,
            lastError: baileys?.last_error ?? null,
            displayNumber: baileys?.display_number ?? null,
            hasConnection: !!baileys,
            activeFrom: baileys?.active_from ?? '08:00',
            activeUntil: baileys?.active_until ?? '21:00',
            timezone: baileys?.timezone ?? 'America/El_Salvador',
          }}
        />
      )}

      {!missingMigration && baileys && !settingsErr && orgSettings && (
        <>
          <AfterHoursForm organizationId={organizationId} enabled={orgSettings.after_hours_reply_enabled} text={orgSettings.after_hours_reply} />
          <div className="border-t border-[hsl(var(--border))] pt-3 flex items-start justify-between gap-3 text-xs">
            <div>
              <p className="font-medium">Notificaciones push</p>
              <p className="text-[hsl(var(--muted))]">Activa los avisos en este dispositivo para este negocio (útil para probar). Los dueños las activan desde su portal.</p>
            </div>
            <PushToggle publicKey={process.env.VAPID_PUBLIC_KEY?.trim() || null} organizationId={organizationId} />
          </div>
        </>
      )}
      {!missingMigration && baileys && settingsErr && <p className={warn}>Aplica la migración <code>021_unattended_notices.sql</code> para activar el aviso fuera de horario y las notificaciones push.</p>}

      {connections.map((c) => {
        const adapter = getAdapter(c.provider)
        const configured = adapter?.isConfigured(process.env) ?? false
        return (
          <div key={c.id} className="rounded-lg border border-[hsl(var(--border))] p-3 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="font-medium">{c.display_number ?? c.route_key} <span className="font-normal text-[hsl(var(--muted))]">· {adapter?.label ?? c.provider}</span></p>
                <p className="text-[hsl(var(--muted))]">
                  {c.status === 'active' ? 'Activa' : 'En pausa'}
                  {c.last_inbound_at ? ` · último mensaje ${new Date(c.last_inbound_at).toLocaleString('es-SV', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}` : ' · aún no ha recibido mensajes'}
                </p>
              </div>
              <div className="flex gap-1.5">
                <form action={setConnectionStatusAction}>
                  <input type="hidden" name="id" value={c.id} /><input type="hidden" name="organization_id" value={organizationId} />
                  <input type="hidden" name="status" value={c.status === 'active' ? 'paused' : 'active'} />
                  <button className="px-2 py-1 rounded border border-[hsl(var(--border))] hover:bg-[hsl(var(--surface-raised))]">{c.status === 'active' ? 'Pausar' : 'Activar'}</button>
                </form>
                <form action={deleteConnectionAction}>
                  <input type="hidden" name="id" value={c.id} /><input type="hidden" name="organization_id" value={organizationId} />
                  <button className="px-2 py-1 rounded border border-red-500/30 text-red-400 hover:bg-red-500/10">Quitar</button>
                </form>
              </div>
            </div>
            {!configured && adapter && <p className={warn}>Faltan variables en Vercel: <code>{adapter.requiredEnv.filter((k) => !process.env[k]?.trim()).join(', ')}</code></p>}
            {c.last_error && <p className="p-2 rounded-lg bg-red-500/10 border border-red-500/20 text-red-300">Último error al enviar: {c.last_error}</p>}
            <p className="text-[hsl(var(--muted))]">Dirección del webhook (pégala en el panel del proveedor): <code className="select-all break-all text-[hsl(var(--foreground))]">{webhookUrl(c.provider)}</code></p>
          </div>
        )
      })}

      {(connections.length > 0 || !!baileys) && (
        <Link href={`/dashboard/clients/${organizationId}/whatsapp`} className="inline-block text-xs text-[hsl(var(--brand))] hover:underline">Ver conversaciones de WhatsApp →</Link>
      )}

      {!missingMigration && (
        <ConnectForm
          organizationId={organizationId}
          assistants={assistants}
          providers={adapters.map((a) => ({ id: a.id, label: a.label, routeKeyHelp: a.routeKeyHelp }))}
        />
      )}
    </div>
  )
}
