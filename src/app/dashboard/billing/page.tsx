import { createClient } from '@/lib/supabase/server'
import { CheckCircle, Wallet } from 'lucide-react'
import { BillingRowActions } from '@/components/dashboard/billing-row-actions'
import { isWompiConfigured } from '@/lib/payments/wompi'
import { PAYMENT_METHOD_LABELS, PAYMENT_PROVIDER_LABELS, PAYMENT_STATUS_LABELS } from '@/lib/payments/catalog'
import { isSubscriptionExpired } from '@/lib/payments/period'
import { SUBSCRIPTION_STATUS_LABELS, formatUSD } from '@/lib/plans'

const dateFmt: Intl.DateTimeFormatOptions = { day: '2-digit', month: 'short', year: 'numeric' }

export default async function BillingPage() {
  const supabase = await createClient()
  const wompiConfigured = isWompiConfigured()
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000'

  const [{ data: subs }, { data: payments }] = await Promise.all([
    supabase
      .from('subscriptions')
      .select('id, status, current_period_end, payment_provider, payment_link_url, organizations(name), plans(name, monthly_price)')
      .order('current_period_end', { ascending: true, nullsFirst: true }),
    supabase
      .from('payments')
      .select('id, amount, method, provider, status, paid_at, created_at, reference, organizations(name)')
      .order('created_at', { ascending: false })
      .limit(20),
  ])

  const now = new Date()

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Cobros</h1>
        <p className="text-sm text-[hsl(var(--muted))] mt-1">Suscripciones, vencimientos y pagos recibidos</p>
      </div>

      {/* Estado de la pasarela */}
      <div className="bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center gap-3 sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[hsl(var(--brand))]/10 flex items-center justify-center">
            <Wallet className="w-4 h-4 text-[hsl(var(--brand))]" />
          </div>
          <div>
            <p className="text-sm font-medium flex items-center gap-2">
              Wompi El Salvador
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${
                  wompiConfigured ? 'bg-green-500/10 text-green-400' : 'bg-[hsl(var(--muted))]/20 text-[hsl(var(--muted))]'
                }`}
              >
                {wompiConfigured && <CheckCircle className="w-3 h-3" />}
                {wompiConfigured ? 'Configurado' : 'Sin configurar'}
              </span>
            </p>
            <p className="text-xs text-[hsl(var(--muted))]">
              Webhook a registrar en panel.wompi.sv:{' '}
              <code className="font-mono">{appUrl}/api/webhooks/wompi</code>
            </p>
          </div>
        </div>
        <p className="text-xs text-[hsl(var(--muted))] sm:max-w-xs">
          Sin Wompi igual puedes cobrar: usa “Registrar pago” para transferencias o efectivo.
        </p>
      </div>

      {/* Suscripciones */}
      <div className="bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl overflow-x-auto">
        <table className="w-full min-w-[720px]">
          <thead>
            <tr className="border-b border-[hsl(var(--border))]">
              {['Negocio', 'Plan', 'Estado', 'Vence', 'Cobro', ''].map((h) => (
                <th key={h} className="text-left text-xs font-medium text-[hsl(var(--muted))] px-4 py-3">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[hsl(var(--border))]">
            {(subs ?? []).length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-sm text-[hsl(var(--muted))]">
                  Aún no hay suscripciones. Se crean al registrar un cliente.
                </td>
              </tr>
            )}
            {(subs ?? []).map((s) => {
              const expired = isSubscriptionExpired(s.status, s.current_period_end, now)
              const statusLabel = expired ? 'Vencida' : SUBSCRIPTION_STATUS_LABELS[s.status] ?? s.status
              const tone = expired || s.status === 'past_due' || s.status === 'cancelled'
                ? 'bg-red-500/10 text-red-400'
                : s.status === 'trialing'
                ? 'bg-yellow-500/10 text-yellow-400'
                : 'bg-green-500/10 text-green-400'
              return (
                <tr key={s.id} className="hover:bg-[hsl(var(--surface-raised))] transition-colors">
                  <td className="px-4 py-3 text-sm font-medium">{s.organizations?.name ?? '—'}</td>
                  <td className="px-4 py-3 text-sm">
                    {s.plans?.name ?? '—'}
                    {s.plans && <span className="block text-xs text-[hsl(var(--muted))]">{formatUSD(s.plans.monthly_price)}/mes</span>}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${tone}`}>{statusLabel}</span>
                  </td>
                  <td className="px-4 py-3 text-xs text-[hsl(var(--muted))]">
                    {s.current_period_end ? new Date(s.current_period_end).toLocaleDateString('es-SV', dateFmt) : '—'}
                  </td>
                  <td className="px-4 py-3 text-xs text-[hsl(var(--muted))]">
                    {s.payment_provider ? PAYMENT_PROVIDER_LABELS[s.payment_provider] ?? s.payment_provider : 'Sin automatizar'}
                  </td>
                  <td className="px-4 py-3">
                    <BillingRowActions
                      subscriptionId={s.id}
                      orgName={s.organizations?.name ?? ''}
                      planPrice={s.plans?.monthly_price ?? 0}
                      linkUrl={s.payment_link_url}
                      wompiConfigured={wompiConfigured}
                    />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* Pagos recientes */}
      <div>
        <h2 className="font-semibold text-sm mb-3">Pagos recientes</h2>
        <div className="bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl divide-y divide-[hsl(var(--border))]">
          {(payments ?? []).length === 0 ? (
            <p className="p-6 text-center text-sm text-[hsl(var(--muted))]">Todavía no hay pagos registrados</p>
          ) : (
            (payments ?? []).map((p) => (
              <div key={p.id} className="flex items-center gap-3 px-4 py-3">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{p.organizations?.name ?? '—'}</p>
                  <p className="text-xs text-[hsl(var(--muted))]">
                    {PAYMENT_METHOD_LABELS[p.method] ?? p.method} · {PAYMENT_PROVIDER_LABELS[p.provider] ?? p.provider}
                    {p.reference ? ` · ${p.reference}` : ''}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-semibold">{formatUSD(p.amount)}</p>
                  <p className="text-xs text-[hsl(var(--muted))]">
                    {PAYMENT_STATUS_LABELS[p.status] ?? p.status} · {new Date(p.paid_at ?? p.created_at).toLocaleDateString('es-SV', dateFmt)}
                  </p>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
