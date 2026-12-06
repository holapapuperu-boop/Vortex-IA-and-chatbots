import { CheckCircle2, CircleAlert, CircleDashed, ListChecks } from 'lucide-react'
import { checkEnv, MIGRATION_PROBES, probeStatus, summarize, type Status } from '@/lib/setup/checks'
import { createAdminClient } from '@/lib/supabase/admin'
import { requirePlatformAdmin } from '@/lib/dashboard/require-admin'

/** Qué falta para dejar todo funcionando. Solo administradores. Nunca muestra valores secretos. */
export async function SetupStatusCard() {
  if (!(await requirePlatformAdmin())) return null
  const env = checkEnv(process.env)
  const admin = createAdminClient()
  const migrations = await Promise.all(
    MIGRATION_PROBES.map(async (p) => {
      // select(columna) limit 0: solo comprueba que existe; no lee datos
      const { error } = await (admin as unknown as { from: (t: string) => { select: (c: string, o?: object) => { limit: (n: number) => Promise<{ error: { code?: string; message?: string } | null }> } } })
        .from(p.table).select(p.column ?? '*').limit(0)
      return { ...p, status: probeStatus(error) as Status }
    })
  )
  const s = summarize(env, migrations)
  const Icon = ({ ok, level, unknown }: { ok: boolean; level: string; unknown?: boolean }) =>
    unknown ? <CircleDashed className="w-4 h-4 text-[hsl(var(--muted))] shrink-0" />
      : ok ? <CheckCircle2 className="w-4 h-4 text-green-400 shrink-0" />
      : <CircleAlert className={`w-4 h-4 shrink-0 ${level === 'required' ? 'text-red-400' : 'text-yellow-400'}`} />

  return (
    <div className="bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl p-5 space-y-4">
      <div className="flex items-center gap-2">
        <ListChecks className="w-4 h-4 text-[hsl(var(--brand))]" />
        <h2 className="font-semibold text-sm">Estado de la instalación</h2>
        <span className={`ml-auto text-xs px-2 py-0.5 rounded-full ${s.requiredMissing ? 'bg-red-500/10 text-red-400' : 'bg-green-500/10 text-green-400'}`}>
          {s.requiredMissing ? `${s.requiredMissing} obligatoria(s) pendiente(s)` : 'Todo lo obligatorio está listo'}
        </span>
      </div>
      <section>
        <h3 className="text-xs font-semibold mb-1.5">Credenciales (Vercel)</h3>
        <ul className="space-y-1.5">
          {env.map((e) => (
            <li key={e.id} className="flex items-start gap-2 text-xs">
              <Icon ok={e.ok} level={e.level} />
              <span><b>{e.label}</b>{e.level === 'optional' && <span className="text-[hsl(var(--muted))]"> · opcional</span>}<span className="block text-[hsl(var(--muted))]">{e.ok ? e.why : `Falta. ${e.why}. Dónde: ${e.where}.`}</span></span>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h3 className="text-xs font-semibold mb-1.5">Migraciones (Supabase → SQL Editor)</h3>
        <ul className="space-y-1.5">
          {migrations.map((m) => (
            <li key={m.id} className="flex items-start gap-2 text-xs">
              <Icon ok={m.status === 'ok'} level={m.level} unknown={m.status === 'unknown'} />
              <span><b>{m.id}</b> · {m.label}{m.level === 'optional' && <span className="text-[hsl(var(--muted))]"> · opcional</span>}
                {m.status === 'missing' && <span className="block text-[hsl(var(--muted))]">Falta aplicarla. {m.note ?? `Archivo supabase/migrations/${m.id}_*.sql`}</span>}
                {m.status === 'unknown' && <span className="block text-[hsl(var(--muted))]">No se pudo comprobar.</span>}</span>
            </li>
          ))}
        </ul>
      </section>
      <p className="text-[11px] text-[hsl(var(--muted))]">Después de cambiar una variable en Vercel hay que volver a desplegar. Esta pantalla solo comprueba si existen; nunca muestra su valor.</p>
    </div>
  )
}
