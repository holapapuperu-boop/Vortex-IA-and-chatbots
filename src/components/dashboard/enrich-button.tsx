'use client'

import { useActionState } from 'react'
import { AlertTriangle, CheckCircle, Loader2, Sparkles } from 'lucide-react'
import { enrichCatalogAction } from '@/lib/dashboard/enrich-actions'
import type { EnrichRun } from '@/lib/knowledge/enrich-service'
import type { ActionResult } from '@/lib/auth/actions'

const initial: ActionResult<EnrichRun> = { success: false, error: '' }

export function EnrichButton({ organizationId, pendingCount }: { organizationId: string; pendingCount: number }) {
  const [state, formAction, pending] = useActionState(enrichCatalogAction, initial)
  const run = state.success ? state.data : undefined

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="organization_id" value={organizationId} />
      <button
        type="submit"
        disabled={pending}
        className="px-4 py-2 rounded-lg bg-[hsl(var(--brand))] text-white text-sm font-medium hover:opacity-90 disabled:opacity-50 flex items-center gap-2"
      >
        {pending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
        {pending ? 'Mejorando… puede tardar hasta un minuto' : pendingCount > 0 ? `Mejorar con IA (${pendingCount} por revisar)` : 'Volver a mejorar con IA'}
      </button>

      {!state.success && state.error && (
        <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-sm">{state.error}</div>
      )}
      {run && !pending && (
        <div className={`flex items-start gap-2 p-3 rounded-lg border text-sm ${run.error ? 'bg-yellow-500/10 border-yellow-500/20 text-yellow-300' : 'bg-green-500/10 border-green-500/20 text-green-400'}`}>
          {run.error ? <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" /> : <CheckCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />}
          <p>
            {run.processed} producto{run.processed !== 1 ? 's' : ''} mejorado{run.processed !== 1 ? 's' : ''}
            {run.suggestions > 0 ? `, ${run.suggestions} descripción(es) nueva(s) por aprobar` : ''}.
            {run.remaining > 0 ? ` Faltan ${run.remaining}: vuelve a pulsar para seguir.` : ''}
            {run.error ? ` ${run.error}` : ''}
          </p>
        </div>
      )}
    </form>
  )
}
