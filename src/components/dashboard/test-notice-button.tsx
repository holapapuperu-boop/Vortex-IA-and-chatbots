'use client'

import { useActionState } from 'react'
import { CheckCircle, Loader2, Send } from 'lucide-react'
import { sendTestNoticeAction } from '@/lib/dashboard/notify-actions'
import type { ActionResult } from '@/lib/auth/actions'

const initial: ActionResult<{ to: number }> = { success: false, error: '' }

export function TestNoticeButton({ organizationId }: { organizationId: string }) {
  const [state, formAction, pending] = useActionState(sendTestNoticeAction, initial)
  const to = state.success ? (state.data?.to ?? 0) : 0
  return (
    <form action={formAction} className="space-y-2">
      <input type="hidden" name="organization_id" value={organizationId} />
      <button
        type="submit" disabled={pending}
        className="px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs hover:bg-[hsl(var(--surface-raised))] disabled:opacity-50 flex items-center gap-1.5"
      >
        {pending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
        Enviar aviso de prueba
      </button>
      {!pending && state.success && (
        <p className="text-xs text-green-400 flex items-center gap-1"><CheckCircle className="w-3.5 h-3.5" /> Enviado a {to} correo{to !== 1 ? 's' : ''}. Revisa la bandeja (y spam).</p>
      )}
      {!pending && !state.success && state.error && <p className="text-xs text-red-400">{state.error}</p>}
    </form>
  )
}
