import { createClient } from '@/lib/supabase/server'
import { CreditCard, Check, Calendar, AlertTriangle } from 'lucide-react'
import { isSubscriptionExpired } from '@/lib/payments/period'
import { PAYMENT_METHOD_LABELS, PAYMENT_STATUS_LABELS } from '@/lib/payments/catalog'
import { SUBSCRIPTION_STATUS_LABELS, formatUSD, planFeatureList } from '@/lib/plans'

export default async function SubscriptionPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null

  const { data: membership } = await supabase
    .from('organization_members')
    .select('organization_id')
    .eq('user_id', user.id)
    .eq('status', 'active')
    .single()

  const orgId = membership?.organization_id ?? ''

  const [{ data: sub }, { data: plans }, { data: payments }] = await Promise.all([
    supabase.from('subscriptions').select('*, plans(*)').eq('organization_id', orgId).maybeSingle(),
    supabase.from('plans').select('*').eq('status', 'active').order('monthly_price', { ascending: true }),
    supabase.from('payments').select('id, amount, method, status, paid_at, created_at, reference').eq('organization_id', orgId).order('created_at', { ascending: false }).limit(12),
  ])
  const expired = sub ? isSubscriptionExpired(sub.status, sub.current_period_end) : false

  const currentPlan = sub?.plans ?? null

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-white">Suscripción</h1>
        <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">Tu plan actual y las opciones disponibles</p>
      </div>

      {sub && currentPlan && (
        <div className="bg-white dark:bg-[#111113] border border-black/[0.07] dark:border-white/[0.08] rounded-xl p-6">
          <div className="flex items-start justify-between">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <CreditCard className="w-4 h-4 text-[hsl(var(--brand))]" />
                <span className="text-sm font-medium text-[hsl(var(--brand))]">Plan actual</span>
              </div>
              <h2 className="text-xl font-bold">{currentPlan.name}</h2>
              <p className="text-[hsl(var(--muted))] text-sm">{formatUSD(currentPlan.monthly_price)}/mes</p>
            </div>
            <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${
              sub.status === 'active' ? 'bg-green-500/10 text-green-400'
              : sub.status === 'trialing' ? 'bg-yellow-500/10 text-yellow-400'
              : 'bg-red-500/10 text-red-400'
            }`}>
              {expired ? 'Vencida' : SUBSCRIPTION_STATUS_LABELS[sub.status] ?? sub.status}
            </span>
          </div>

          {sub.current_period_end && (
            <div className="flex items-center gap-2 mt-4 pt-4 border-t border-[hsl(var(--border))] text-sm text-[hsl(var(--muted))]">
              <Calendar className="w-4 h-4" />
              <span>
                {sub.status === 'trialing' ? 'La prueba vence' : 'Próxima renovación'}:{' '}
                <span className="font-medium text-[hsl(var(--foreground))]">
                  {new Date(sub.current_period_end).toLocaleDateString('es-SV', {
                    day: 'numeric', month: 'long', year: 'numeric',
                  })}
                </span>
              </span>
            </div>
          )}

          {expired && (
            <div className="flex items-start gap-2 mt-4 p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-sm text-red-400">
              <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
              <span>Tu suscripción venció y el asistente está pausado. Realiza tu pago para reactivarlo.</span>
            </div>
          )}
          {sub.payment_link_url && (
            <a href={sub.payment_link_url} target="_blank" rel="noopener noreferrer"
              className="inline-block mt-4 px-4 py-2 rounded-lg bg-[hsl(var(--brand))] text-white text-sm font-medium hover:opacity-90">
              {expired || sub.status !== 'active' ? 'Pagar con tarjeta' : 'Gestionar pago automático'}
            </a>
          )}
        </div>
      )}

      <div>
        <h2 className="font-semibold mb-3">Historial de pagos</h2>
        <div className="bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl divide-y divide-[hsl(var(--border))]">
          {(payments ?? []).length === 0 ? (
            <p className="p-5 text-center text-sm text-[hsl(var(--muted))]">Aún no hay pagos registrados</p>
          ) : (payments ?? []).map((p) => (
            <div key={p.id} className="flex items-center justify-between px-4 py-3 text-sm">
              <div>
                <p className="font-medium">{PAYMENT_METHOD_LABELS[p.method] ?? p.method}{p.reference ? ` · ${p.reference}` : ''}</p>
                <p className="text-xs text-[hsl(var(--muted))]">{new Date(p.paid_at ?? p.created_at).toLocaleDateString('es-SV', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
              </div>
              <div className="text-right">
                <p className="font-semibold">{formatUSD(p.amount)}</p>
                <p className="text-xs text-[hsl(var(--muted))]">{PAYMENT_STATUS_LABELS[p.status] ?? p.status}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div>
        <h2 className="font-semibold mb-3">Planes disponibles</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {(plans ?? []).map((plan) => {
            const isCurrent = plan.id === currentPlan?.id
            return (
              <div
                key={plan.id}
                className={`bg-[hsl(var(--surface))] border rounded-xl p-5 ${
                  isCurrent
                    ? 'border-[hsl(var(--brand))]/50 ring-1 ring-[hsl(var(--brand))]/20'
                    : 'border-[hsl(var(--border))]'
                }`}
              >
                <div className="flex items-start justify-between mb-3">
                  <h3 className="font-bold">{plan.name}</h3>
                  {isCurrent && (
                    <span className="text-xs bg-[hsl(var(--brand))]/10 text-[hsl(var(--brand))] px-2 py-0.5 rounded-full font-medium">
                      Actual
                    </span>
                  )}
                </div>
                <div className="mb-4">
                  <span className="text-2xl font-bold">{formatUSD(plan.monthly_price)}</span>
                  <span className="text-[hsl(var(--muted))] text-sm">/mes</span>
                </div>
                <div className="space-y-2 text-sm">
                  {[
                    `${plan.assistant_limit} asistente${plan.assistant_limit !== 1 ? 's' : ''}`,
                    `${plan.message_limit.toLocaleString('es-SV')} mensajes/mes`,
                    ...planFeatureList(plan.features),
                  ].map((feature) => (
                    <div key={feature} className="flex items-center gap-2">
                      <Check className="w-3.5 h-3.5 text-green-400 flex-shrink-0" />
                      <span>{feature}</span>
                    </div>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
        <p className="text-xs text-[hsl(var(--muted))] mt-3">
          Los cambios de plan los gestiona el equipo de VORTEX Digital Solutions.
        </p>
      </div>
    </div>
  )
}
