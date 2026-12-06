'use client'

import { useActionState } from 'react'
import { CheckCircle, Loader2 } from 'lucide-react'
import { uploadDocumentAction, type DocumentSaved } from '@/lib/dashboard/knowledge-actions'
import type { ActionResult } from '@/lib/auth/actions'

interface Props {
  organizationId: string
  assistants: { id: string; name: string }[]
}

const initial: ActionResult<DocumentSaved> = { success: false, error: '' }
const inputClass =
  'w-full px-3 py-2 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--surface-raised))] text-sm focus:outline-none focus:ring-2 focus:ring-[hsl(var(--brand))]/40'

export function DocumentUploadForm({ organizationId, assistants }: Props) {
  const [state, formAction, pending] = useActionState(uploadDocumentAction, initial)

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="organization_id" value={organizationId} />
      <div>
        <label className="block text-sm font-medium mb-1.5">Título <span className="text-[hsl(var(--muted))] font-normal">(opcional si subes un PDF)</span></label>
        <input name="title" maxLength={200} className={inputClass} placeholder="Ej: Políticas de garantía" disabled={pending} />
      </div>
      <div>
        <label className="block text-sm font-medium mb-1.5">PDF con texto</label>
        <input type="file" name="file" accept=".pdf,application/pdf" className={inputClass} disabled={pending} />
        <p className="text-xs text-[hsl(var(--muted))] mt-1.5">Máx. 4 MB y 100 páginas. Los PDF escaneados (fotos) todavía no se leen.</p>
      </div>
      <div>
        <label className="block text-sm font-medium mb-1.5">…o pega el texto</label>
        <textarea name="text" rows={4} className={inputClass} placeholder="Pega aquí políticas, preguntas frecuentes, menús…" disabled={pending} />
      </div>
      {assistants.length > 1 && (
        <div>
          <label className="block text-sm font-medium mb-1.5">¿Para qué asistente?</label>
          <select name="assistant_id" className={inputClass} defaultValue="" disabled={pending}>
            <option value="">Todos los asistentes del negocio</option>
            {assistants.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </div>
      )}
      <button
        type="submit" disabled={pending}
        className="px-4 py-2 rounded-lg bg-[hsl(var(--brand))] text-white text-sm font-medium hover:opacity-90 disabled:opacity-50 flex items-center gap-2"
      >
        {pending && <Loader2 className="w-4 h-4 animate-spin" />}
        Guardar documento
      </button>
      {!state.success && state.error && (
        <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-sm">{state.error}</div>
      )}
      {state.success && state.data && (
        <div className="flex items-center gap-2 p-3 rounded-lg bg-green-500/10 border border-green-500/20 text-green-400 text-sm">
          <CheckCircle className="w-4 h-4" /> “{state.data.title}” guardado en {state.data.chunks} parte{state.data.chunks !== 1 ? 's' : ''}.
        </div>
      )}
    </form>
  )
}
