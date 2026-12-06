'use client'

import { useActionState } from 'react'
import { requestPasswordResetAction, type ActionResult } from '@/lib/auth/actions'
import { Loader2, CheckCircle } from 'lucide-react'

const initialState: ActionResult = { success: false, error: '' }

export function ResetPasswordForm() {
  const [state, formAction, isPending] = useActionState(requestPasswordResetAction, initialState)

  if (state.success) {
    return (
      <div className="text-center py-4">
        <div className="w-12 h-12 rounded-full bg-green-500/10 flex items-center justify-center mx-auto mb-4">
          <CheckCircle className="w-6 h-6 text-green-400" />
        </div>
        <h3 className="font-semibold text-[hsl(var(--foreground))] mb-2">
          Revisa tu correo
        </h3>
        <p className="text-sm text-[hsl(var(--muted))]">
          Si existe una cuenta con ese email, recibirás un enlace para restablecer tu contraseña en los próximos minutos.
        </p>
      </div>
    )
  }

  return (
    <form action={formAction} className="space-y-4">
      <div>
        <label className="block text-sm font-medium text-[hsl(var(--foreground))] mb-1.5">
          Correo electrónico
        </label>
        <input
          type="email"
          name="email"
          placeholder="tu@email.com"
          className="w-full px-3 py-2.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--surface-raised))] text-[hsl(var(--foreground))] text-sm placeholder:text-[hsl(var(--muted))] focus:outline-none focus:ring-2 focus:ring-[hsl(var(--brand))]/40 transition-shadow"
          disabled={isPending}
        />
      </div>

      {!state.success && state.error && (
        <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20">
          <p className="text-red-400 text-sm">{state.error}</p>
        </div>
      )}

      <button
        type="submit"
        disabled={isPending}
        className="w-full py-2.5 px-4 rounded-lg bg-[hsl(var(--brand))] text-white font-medium text-sm hover:opacity-90 active:opacity-80 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
      >
        {isPending ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            Enviando...
          </>
        ) : (
          'Enviar enlace de recuperación'
        )}
      </button>
    </form>
  )
}
