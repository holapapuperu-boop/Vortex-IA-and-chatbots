import { createClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import { Users, Bot, MessageSquare, Mail, Plus } from 'lucide-react'
import Link from 'next/link'
import { InviteClientButton } from '@/components/dashboard/invite-client-button'
import { ClientStatusSelect } from '@/components/dashboard/client-status-select'
import { SUBSCRIPTION_STATUS_LABELS } from '@/lib/plans'
import { NotifyCard } from '@/components/dashboard/notify-card'
import { ChannelCard } from '@/components/dashboard/channel-card'
import { BookingCard } from '@/components/dashboard/booking-card'
import { GoogleCalendarCard } from '@/components/dashboard/gcal-card'
import { parseBookingSettings } from '@/lib/booking/settings'
import { toolDenial } from '@/lib/assistant-config/entitlements'
import { resolveTier } from '@/lib/builder/plan'

interface Props {
  params: Promise<{ id: string }>
}

export default async function ClientDetailPage({ params }: Props) {
  const { id } = await params
  const supabase = await createClient()

  const { data: org } = await supabase
    .from('organizations')
    .select(`
      *,
      subscriptions(*, plans(*)),
      organization_members(*, profiles(full_name, email, platform_role)),
      assistants(id, name, status, builder_config),
      invitations(id, email, role, created_at, accepted_at, expires_at)
    `)
    .eq('id', id)
    .single()

  if (!org) notFound()

  const sub = Array.isArray(org.subscriptions) ? org.subscriptions[0] : org.subscriptions
  const plan = sub?.plans ?? null
  const members = Array.isArray(org.organization_members) ? org.organization_members : []
  const assistants = Array.isArray(org.assistants) ? org.assistants : []
  const invitations = Array.isArray(org.invitations) ? org.invitations : []
  const pendingInvites = invitations.filter((i) => !i.accepted_at && new Date(i.expires_at) > new Date())

  return (
    <div className="p-6 space-y-6 max-w-4xl">
      {/* Back + header */}
      <div>
        <Link href="/dashboard/clients" className="text-sm text-[hsl(var(--muted))] hover:text-[hsl(var(--foreground))] transition-colors">
          ← Clientes
        </Link>
        <div className="flex items-start justify-between mt-2">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-[hsl(var(--brand))]/10 flex items-center justify-center">
              <span className="text-[hsl(var(--brand))] font-bold text-xl">
                {org.name.charAt(0).toUpperCase()}
              </span>
            </div>
            <div>
              <h1 className="text-2xl font-bold">{org.name}</h1>
              <p className="text-sm text-[hsl(var(--muted))]">/{org.slug}</p>
            </div>
          </div>
          <ClientStatusSelect orgId={org.id} currentStatus={org.status} />
        </div>
      </div>

      {/* Stats rápidas */}
      <div className="grid grid-cols-3 gap-4">
        {[
          { icon: Users, label: 'Miembros', value: members.length, color: 'text-blue-400', bg: 'bg-blue-500/10' },
          { icon: Bot, label: 'Asistentes', value: assistants.length, color: 'text-[hsl(var(--brand))]', bg: 'bg-[hsl(var(--brand))]/10' },
          { icon: MessageSquare, label: 'Plan activo', value: plan?.name ?? '—', color: 'text-green-400', bg: 'bg-green-500/10' },
        ].map((s) => {
          const Icon = s.icon
          return (
            <div key={s.label} className="bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl p-4">
              <div className={`w-8 h-8 rounded-lg ${s.bg} flex items-center justify-center mb-2`}>
                <Icon className={`w-4 h-4 ${s.color}`} />
              </div>
              <p className="text-lg font-bold">{s.value}</p>
              <p className="text-xs text-[hsl(var(--muted))]">{s.label}</p>
            </div>
          )
        })}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Miembros */}
        <div className="bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl">
          <div className="flex items-center justify-between p-4 border-b border-[hsl(var(--border))]">
            <h2 className="font-semibold text-sm">Miembros</h2>
            <InviteClientButton orgId={org.id} orgName={org.name} />
          </div>
          {members.length === 0 ? (
            <div className="p-6 text-center text-sm text-[hsl(var(--muted))]">
              <Mail className="w-6 h-6 mx-auto mb-2 opacity-30" />
              Sin miembros — envía una invitación
            </div>
          ) : (
            <div className="divide-y divide-[hsl(var(--border))]">
              {members.map((m) => (
                <div key={m.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="w-7 h-7 rounded-full bg-[hsl(var(--surface-raised))] flex items-center justify-center text-xs font-medium flex-shrink-0">
                    {(m.profiles?.full_name ?? m.profiles?.email ?? '?').charAt(0).toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{m.profiles?.full_name ?? m.profiles?.email}</p>
                    <p className="text-xs text-[hsl(var(--muted))]">{m.role}</p>
                  </div>
                  <span className={`text-xs px-2 py-0.5 rounded-full ${
                    m.status === 'active' ? 'bg-green-500/10 text-green-400' : 'bg-[hsl(var(--muted))]/20 text-[hsl(var(--muted))]'
                  }`}>
                    {m.status === 'active' ? 'Activo' : m.status}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Invitaciones pendientes */}
          {pendingInvites.length > 0 && (
            <div className="border-t border-[hsl(var(--border))] p-3">
              <p className="text-xs text-[hsl(var(--muted))] font-medium mb-2">Invitaciones pendientes</p>
              {pendingInvites.map((inv) => (
                <div key={inv.id} className="flex items-center gap-2 py-1.5">
                  <Mail className="w-3.5 h-3.5 text-yellow-400 flex-shrink-0" />
                  <span className="text-xs truncate flex-1">{inv.email}</span>
                  <span className="text-xs text-yellow-400">Pendiente</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Avisos al negocio */}
        <NotifyCard organizationId={org.id} contactEmail={org.contact_email} notifyLeads={(org as { notify_leads?: boolean }).notify_leads} />

        {/* Citas */}
        <BookingCard
          organizationId={org.id}
          settings={parseBookingSettings((org as { booking_settings?: unknown }).booking_settings)}
          missingMigration={!('booking_settings' in org)}
          planIncludesBooking={toolDenial('agendar_cita', resolveTier(plan), { sensitiveBusiness: false, volatilePricing: false }) === null}
        />

        <GoogleCalendarCard
          organizationId={org.id}
          calendarId={(org as { google_calendar_id?: string | null }).google_calendar_id ?? null}
          missingMigration={!('google_calendar_id' in org)}
        />

        {/* WhatsApp */}
        <ChannelCard organizationId={org.id} assistants={assistants.filter((a) => a.status === 'active').map((a) => ({ id: a.id, name: a.name }))} />

        {/* Catálogo y documentos */}
        <Link
          href={`/dashboard/clients/${org.id}/knowledge`}
          className="block bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl p-4 hover:border-[hsl(var(--brand))] transition-colors"
        >
          <h2 className="font-semibold text-sm">Catálogo y documentos →</h2>
          <p className="text-xs text-[hsl(var(--muted))] mt-1">Sube productos (Excel/CSV) y documentos (PDF), y revisa la calidad de los datos con ayuda de IA.</p>
        </Link>

        {/* Asistentes */}
        <div className="bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl">
          <div className="flex items-center justify-between p-4 border-b border-[hsl(var(--border))]">
            <h2 className="font-semibold text-sm">Asistentes IA</h2>
            <Link
              href={`/dashboard/clients/${org.id}/assistants/builder`}
              className="flex items-center gap-1 text-xs font-medium text-[hsl(var(--brand))] hover:opacity-80"
            >
              <Plus className="w-3.5 h-3.5" /> Nuevo asistente
            </Link>
          </div>
          {assistants.length === 0 ? (
            <div className="p-6 text-center text-sm text-[hsl(var(--muted))]">
              <Bot className="w-6 h-6 mx-auto mb-2 opacity-30" />
              Sin asistentes configurados
            </div>
          ) : (
            <div className="divide-y divide-[hsl(var(--border))]">
              {assistants.map((a) => (
                <div key={a.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="w-7 h-7 rounded-lg bg-[hsl(var(--brand))]/10 flex items-center justify-center">
                    <Bot className="w-3.5 h-3.5 text-[hsl(var(--brand))]" />
                  </div>
                  <Link href={`/dashboard/clients/${org.id}/assistants/${a.id}`} className="text-sm flex-1 hover:underline">
                    {a.name}
                  </Link>
                  {a.builder_config && <Link href={`/dashboard/clients/${org.id}/assistants/builder?assistant=${a.id}`} className="text-xs text-[hsl(var(--brand))] hover:underline">Editar reglas</Link>}
                  <span className={`text-xs px-2 py-0.5 rounded-full ${
                    a.status === 'active' ? 'bg-green-500/10 text-green-400' : 'bg-[hsl(var(--muted))]/20 text-[hsl(var(--muted))]'
                  }`}>
                    {a.status === 'active' ? 'Activo' : a.status === 'draft' ? 'Borrador' : 'Inactivo'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Info de suscripción */}
      {sub && (
        <div className="bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl p-4">
          <h2 className="font-semibold text-sm mb-3">Suscripción</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
            <div>
              <p className="text-xs text-[hsl(var(--muted))]">Plan</p>
              <p className="font-medium">{plan?.name ?? '—'}</p>
            </div>
            <div>
              <p className="text-xs text-[hsl(var(--muted))]">Precio</p>
              <p className="font-medium">{plan?.monthly_price != null ? `$${plan.monthly_price}/mes` : '—'}</p>
            </div>
            <div>
              <p className="text-xs text-[hsl(var(--muted))]">Estado</p>
              <p className="font-medium">{SUBSCRIPTION_STATUS_LABELS[sub.status] ?? '—'}</p>
            </div>
            <div>
              <p className="text-xs text-[hsl(var(--muted))]">Vence</p>
              <p className="font-medium">
                {sub.current_period_end
                  ? new Date(sub.current_period_end).toLocaleDateString('es-SV')
                  : '—'}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
