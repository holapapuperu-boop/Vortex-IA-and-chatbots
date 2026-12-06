'use client'

import { useActionState } from 'react'
import { CheckCircle, FlaskConical, Loader2, XCircle } from 'lucide-react'
import { runSelfTestAction } from '@/lib/dashboard/selftest-actions'
import type { SelfTestRun } from '@/lib/knowledge/selftest-service'
import { KIND_LABEL } from '@/lib/knowledge/selftest'
import type { ActionResult } from '@/lib/auth/actions'

const initial: ActionResult<SelfTestRun> = { success: false, error: '' }

export function SelfTest({ organizationId, assistants }: { organizationId: string; assistants: { id: string; name: string }[] }) {
  const [state, formAction, pending] = useActionState(runSelfTestAction, initial)
  const run = state.success ? state.data : undefined

  return (
    <section className="bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl p-6 space-y-4">
      <div>
        <h2 className="font-semibold">Probar el asistente antes de publicar</h2>
        <p className="text-sm text-[hsl(var(--muted))] mt-1">
          Hace unas 10 preguntas armadas con este catálogo (precios, modismos, “¿qué tienen?” y cosas que no existen) y revisa que el asistente
          responda bien y no invente. Tarda menos de un minuto.
        </p>
      </div>

      <form action={formAction} className="flex flex-wrap items-center gap-3">
        <input type="hidden" name="organization_id" value={organizationId} />
        {assistants.length > 1 ? (
          <select name="assistant_id" className="px-3 py-2 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--surface-raised))] text-sm">
            {assistants.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        ) : (
          <input type="hidden" name="assistant_id" value={assistants[0]?.id ?? ''} />
        )}
        <button
          type="submit" disabled={pending}
          className="px-4 py-2 rounded-lg bg-[hsl(var(--brand))] text-white text-sm font-medium hover:opacity-90 disabled:opacity-50 flex items-center gap-2"
        >
          {pending ? <Loader2 className="w-4 h-4 animate-spin" /> : <FlaskConical className="w-4 h-4" />}
          {pending ? 'Probando…' : 'Correr pruebas'}
        </button>
      </form>

      {!state.success && state.error && (
        <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-sm">{state.error}</div>
      )}

      {run && !pending && (
        <div className="space-y-3">
          <p className="text-sm font-medium">
            {run.passed} de {run.total} pruebas bien
            {run.passed === run.total ? ' — listo para publicar.' : ' — revisa las que fallaron antes de publicar.'}
            {run.skipped > 0 && <span className="text-[hsl(var(--muted))]"> ({run.skipped} no alcanzaron a correr; vuelve a probar.)</span>}
          </p>
          <ul className="space-y-2">
            {[...run.rows].sort((a, b) => Number(a.pass) - Number(b.pass)).map((r) => (
              <li key={r.id} className="border border-[hsl(var(--border))] rounded-lg p-3 text-sm">
                <div className="flex items-start gap-2">
                  {r.pass ? <CheckCircle className="w-4 h-4 mt-0.5 text-green-400 flex-shrink-0" /> : <XCircle className="w-4 h-4 mt-0.5 text-red-400 flex-shrink-0" />}
                  <div className="min-w-0 flex-1">
                    <p><span className="text-xs text-[hsl(var(--muted))] mr-2">{KIND_LABEL[r.kind]}</span>“{r.question}”</p>
                    {!r.pass && r.reason && <p className="text-xs text-red-400 mt-1">{r.reason}</p>}
                    {r.reply && (
                      <details className="mt-1">
                        <summary className="text-xs text-[hsl(var(--muted))] cursor-pointer">Ver respuesta</summary>
                        <p className="text-xs mt-1 whitespace-pre-wrap break-words text-[hsl(var(--muted))]">{r.reply}</p>
                      </details>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
