'use client'

import { useActionState } from 'react'
import { CheckCircle, Loader2 } from 'lucide-react'
import type { ActionResult } from '@/lib/auth/actions'
import { saveAfterHoursReplyAction } from '@/lib/dashboard/channel-actions'
import { DEFAULT_AFTER_HOURS_REPLY, MAX_AFTER_HOURS_REPLY } from '@/lib/channels/after-hours'

const initial: ActionResult = { success: false, error: '' }

/** Aviso automático al cliente cuando escribe fuera del horario de atención: se activa y se edita el texto. */
export function AfterHoursForm({ organizationId, enabled, text }: { organizationId: string; enabled: boolean; text: string | null }) {
  const [state, save, saving] = useActionState(saveAfterHoursReplyAction, initial)
  return (
    <form action={save} className="border-t border-[hsl(var(--border))] pt-3 space-y-2 text-xs">
      <input type="hidden" name="organization_id" value={organizationId} />
      <p className="font-medium">Aviso al cliente fuera de horario</p>
      <p className="text-[hsl(var(--muted))]">
        Si un cliente escribe fuera del horario, recibe este mensaje una sola vez por conversación y el negocio recibe un aviso (correo y notificación push). La conversación queda marcada como pendiente hasta que una persona responda.
      </p>
      <label className="flex items-center gap-2"><input type="checkbox" name="after_hours_reply_enabled" defaultChecked={enabled} /> Avisar al cliente automáticamente</label>
      <textarea
        name="after_hours_reply" defaultValue={text ?? ''} maxLength={MAX_AFTER_HOURS_REPLY} rows={3} placeholder={DEFAULT_AFTER_HOURS_REPLY}
        className="w-full px-2.5 py-1.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--surface-raised))] text-sm"
      />
      <p className="text-[hsl(var(--muted))]">Déjalo vacío para usar el texto por defecto (el gris). Máximo {MAX_AFTER_HOURS_REPLY} caracteres.</p>
      <button disabled={saving} className="px-3 py-1.5 rounded-lg text-xs font-medium border border-[hsl(var(--border))] hover:bg-[hsl(var(--surface-raised))] disabled:opacity-50 flex items-center gap-1.5">
        {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Guardar aviso'}
      </button>
      {!saving && state.success && <p className="text-green-400 flex items-center gap-1"><CheckCircle className="w-3.5 h-3.5" /> Guardado.</p>}
      {!saving && !state.success && state.error && <p className="text-red-400">{state.error}</p>}
    </form>
  )
}
