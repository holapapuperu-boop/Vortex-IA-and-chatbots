import { createClient } from '@/lib/supabase/server'
import { CheckCircle, ExternalLink, KeyRound } from 'lucide-react'
import { PROVIDER_CATALOG } from '@/lib/ai/catalog'
import { configuredProviders, getDefaultProviderId } from '@/lib/ai/providers'
import { ProviderTestButton } from '@/components/dashboard/provider-test-button'

export default async function AiEnginePage() {
  const supabase = await createClient()
  const configured = configuredProviders()
  const defaultId = getDefaultProviderId()

  const now = new Date()
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString()

  const { data: usage } = await supabase
    .from('usage_records')
    .select('provider, input_tokens, output_tokens')
    .gte('created_at', monthStart)

  const byProvider = (usage ?? []).reduce<Record<string, { calls: number; input: number; output: number }>>((acc, r) => {
    const cur = (acc[r.provider] ??= { calls: 0, input: 0, output: 0 })
    cur.calls += 1
    cur.input += r.input_tokens
    cur.output += r.output_tokens
    return acc
  }, {})

  const configuredCount = Object.values(configured).filter(Boolean).length

  return (
    <div className="p-6 space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold">Motor IA</h1>
        <p className="text-sm text-[hsl(var(--muted))] mt-1">
          {configuredCount} de {PROVIDER_CATALOG.length} proveedores configurados · proveedor por defecto:{' '}
          <span className="font-medium text-[hsl(var(--foreground))]">
            {PROVIDER_CATALOG.find((p) => p.id === defaultId)?.label}
          </span>
        </p>
      </div>

      {/* Cómo configurar */}
      <div className="bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl p-5">
        <div className="flex items-center gap-2 mb-3">
          <KeyRound className="w-4 h-4 text-[hsl(var(--brand))]" />
          <h2 className="font-semibold text-sm">Cómo agregar una API key</h2>
        </div>
        <ol className="text-sm text-[hsl(var(--muted))] space-y-1.5 list-decimal list-inside">
          <li>Crea la key en la consola del proveedor (enlace en cada tarjeta).</li>
          <li>
            Pégala en <code className="font-mono text-xs">.env.local</code> (local) o en Variables de Entorno de Vercel
            (producción), con el nombre exacto que se indica abajo.
          </li>
          <li>Reinicia el servidor / vuelve a desplegar y pulsa “Probar conexión”.</li>
        </ol>
        <p className="text-xs text-[hsl(var(--muted))] mt-3">
          Las keys viven solo en el servidor: nunca se envían al navegador ni se guardan en la base de datos. Para
          cambiar el proveedor por defecto de los asistentes nuevos usa{' '}
          <code className="font-mono">AI_DEFAULT_PROVIDER</code>.
        </p>
      </div>

      {/* Proveedores */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {PROVIDER_CATALOG.map((p) => {
          const ok = configured[p.id]
          const u = byProvider[p.id]
          return (
            <div key={p.id} className="bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-semibold">{p.label}</h3>
                  <p className="text-xs text-[hsl(var(--muted))] mt-0.5">{p.hint}</p>
                </div>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium flex-shrink-0 ${
                    ok ? 'bg-green-500/10 text-green-400' : 'bg-[hsl(var(--muted))]/20 text-[hsl(var(--muted))]'
                  }`}
                >
                  {ok && <CheckCircle className="w-3 h-3" />}
                  {ok ? 'Configurado' : 'Sin configurar'}
                </span>
              </div>

              <dl className="text-xs space-y-1">
                <div className="flex justify-between gap-2">
                  <dt className="text-[hsl(var(--muted))]">Variable</dt>
                  <dd className="font-mono">{p.envKey}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[hsl(var(--muted))]">Modelo por defecto</dt>
                  <dd className="font-mono">{p.defaultModel}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[hsl(var(--muted))]">Consumo este mes</dt>
                  <dd>
                    {u
                      ? `${u.calls} llamadas · ${(u.input + u.output).toLocaleString('es-SV')} tokens`
                      : '—'}
                  </dd>
                </div>
              </dl>

              <div className="flex items-start justify-between gap-3 pt-1">
                <ProviderTestButton providerId={p.id} disabled={!ok} />
                <a
                  href={p.keyUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1 text-xs text-[hsl(var(--brand))] hover:opacity-80 flex-shrink-0"
                >
                  Obtener key <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
