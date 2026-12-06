import { createClient } from '@/lib/supabase/server'
import { Check } from 'lucide-react'
import { formatUSD, planFeatureList } from '@/lib/plans'

export default async function PlansPage() {
  const supabase = await createClient()

  const [{ data: plans }, { data: subs }] = await Promise.all([
    supabase.from('plans').select('*').order('monthly_price', { ascending: true }),
    supabase.from('subscriptions').select('plan_id').in('status', ['active', 'trialing']),
  ])

  const countByPlan = (subs ?? []).reduce<Record<string, number>>((acc, s) => {
    acc[s.plan_id] = (acc[s.plan_id] ?? 0) + 1
    return acc
  }, {})

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Planes</h1>
        <p className="text-sm text-[hsl(var(--muted))] mt-1">
          Precios y límites por plan
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {(plans ?? []).map((plan) => (
          <div
            key={plan.id}
            className={`bg-[hsl(var(--surface))] border rounded-xl overflow-hidden ${
              plan.name === 'Profesional'
                ? 'border-[hsl(var(--brand))]/50 ring-1 ring-[hsl(var(--brand))]/20'
                : 'border-[hsl(var(--border))]'
            }`}
          >
            {plan.name === 'Profesional' && (
              <div className="bg-[hsl(var(--brand))] text-white text-xs font-medium text-center py-1.5">
                Más popular
              </div>
            )}
            <div className="p-5">
              <div className="flex items-center justify-between mb-1">
                <h3 className="font-bold text-lg">{plan.name}</h3>
                <span className="text-xs bg-[hsl(var(--surface-raised))] px-2 py-0.5 rounded-full text-[hsl(var(--muted))]">
                  {countByPlan[plan.id] ?? 0} en uso
                </span>
              </div>
              {plan.description && (
                <p className="text-xs text-[hsl(var(--muted))] mb-3">{plan.description}</p>
              )}

              <div className="mb-1">
                <span className="text-3xl font-bold">{formatUSD(plan.monthly_price)}</span>
                <span className="text-[hsl(var(--muted))] text-sm">/mes</span>
              </div>
              <p className="text-xs text-[hsl(var(--muted))] mb-4">
                + {formatUSD(plan.setup_price)} de instalación
              </p>

              <div className="space-y-2 text-sm">
                <Feature text={`${plan.assistant_limit} asistente${plan.assistant_limit !== 1 ? 's' : ''}`} />
                <Feature text={`${plan.message_limit.toLocaleString('es-SV')} mensajes/mes`} />
                {planFeatureList(plan.features).map((f) => (
                  <Feature key={f} text={f} />
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>

      <p className="text-xs text-[hsl(var(--muted))]">
        Por ahora los planes se editan directamente en la base de datos; la edición desde la UI llega con la fase de pagos.
      </p>
    </div>
  )
}

function Feature({ text }: { text: string }) {
  return (
    <div className="flex items-center gap-2">
      <Check className="w-3.5 h-3.5 flex-shrink-0 text-green-400" />
      <span>{text}</span>
    </div>
  )
}
