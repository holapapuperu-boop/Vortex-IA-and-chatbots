'use client'

import { useActionState } from 'react'
import { Loader2 } from 'lucide-react'
import { createKnowledgeAction } from '@/lib/portal/actions'
import type { ActionResult } from '@/lib/auth/actions'

interface Props {
  assistants: { id: string; name: string }[]
}

const initialState: ActionResult = { success: false, error: '' }

const inputClass =
  'w-full px-3 py-2.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--surface-raised))] text-sm placeholder:text-[hsl(var(--muted))] focus:outline-none focus:ring-2 focus:ring-[hsl(var(--brand))]/40 transition-shadow'

export function KnowledgeForm({ assistants }: Props) {
  const [state, formAction, isPending] = useActionState(createKnowledgeAction, initialState)

  return (
    <form action={formAction} className="space-y-5">
      <div>
        <label className="block text-sm font-medium mb-1.5">
          Título <span className="text-red-400">*</span>
        </label>
        <input name="title" placeholder="Ej: Horarios de atención" className={inputClass} disabled={isPending} />
      </div>

      <div>
        <label className="block text-sm font-medium mb-1.5">
          Contenido <span className="text-red-400">*</span>
        </label>
        <textarea
          name="content"
          rows={8}
          placeholder="Lunes a viernes de 8:00 a.m. a 6:00 p.m. Sábados de 8:00 a.m. a 12:00 m. Domingos cerrado."
          className={`${inputClass} resize-y`}
          disabled={isPending}
        />
        <p className="text-xs text-[hsl(var(--muted))] mt-1">
          Escribe como si le explicaras a un empleado nuevo. Una idea por entrada funciona mejor.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium mb-1.5">
            Categoría <span className="text-[hsl(var(--muted))] font-normal">(opcional)</span>
          </label>
          <input name="category" placeholder="Horarios, Precios, Servicios…" className={inputClass} disabled={isPending} />
        </div>
        <div>
          <label className="block text-sm font-medium mb-1.5">Disponible para</label>
          <select name="assistant_id" defaultValue="" className={inputClass} disabled={isPending}>
            <option value="">Todos mis asistentes</option>
            {assistants.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
        </div>
      </div>

      {!state.success && state.error && (
        <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20">
          <p className="text-red-400 text-sm">{state.error}</p>
        </div>
      )}

      <div className="flex gap-3">
        <a
          href="/portal/knowledge"
          className="flex-1 py-2.5 rounded-lg border border-[hsl(var(--border))] text-sm font-medium text-center hover:bg-[hsl(var(--surface-raised))] transition-colors"
        >
          Cancelar
        </a>
        <button
          type="submit"
          disabled={isPending}
          className="flex-1 py-2.5 rounded-lg bg-[hsl(var(--brand))] text-white font-medium text-sm hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center justify-center gap-2"
        >
          {isPending ? <><Loader2 className="w-4 h-4 animate-spin" /> Guardando...</> : 'Guardar entrada'}
        </button>
      </div>
    </form>
  )
}
