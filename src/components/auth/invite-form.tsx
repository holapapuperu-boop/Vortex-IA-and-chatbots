'use client'

import { useActionState } from 'react'
import { acceptInvitationAction, type ActionResult } from '@/lib/auth/actions'
import { Loader2, Eye, EyeOff } from 'lucide-react'
import { useState } from 'react'

interface InviteFormProps {
  token: string
  email: string
  organizationName: string
}

const initialState: ActionResult = { success: false, error: '' }

export function InviteForm({ token, email }: InviteFormProps) {
  const [state, formAction, isPending] = useActionState(acceptInvitationAction, initialState)
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)

  const fieldErrors = !state.success ? state.fieldErrors : undefined

  return (
    <form action={formAction} className="space-y-4">
      {/* Token oculto */}
      <input type="hidden" name="token" value={token} />

      {/* Email (solo lectura) */}
      <div>
        <label className="block text-sm font-medium text-[hsl(var(--foreground))] mb-1.5">
          Correo electrónico
        </label>
        <input
          type="email"
          value={email}
          readOnly
          className="w-full px-3 py-2.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--surface-raised))]/50 text-[hsl(var(--muted))] text-sm cursor-not-allowed"
        />
      </div>

      {/* Nombre completo */}
      <div>
        <label className="block text-sm font-medium text-[hsl(var(--foreground))] mb-1.5">
          Nombre completo
        </label>
        <input
          type="text"
          name="full_name"
          placeholder="Tu nombre y apellido"
          className={`w-full px-3 py-2.5 rounded-lg border bg-[hsl(var(--surface-raised))] text-[hsl(var(--foreground))] text-sm placeholder:text-[hsl(var(--muted))] focus:outline-none focus:ring-2 focus:ring-[hsl(var(--brand))]/40 transition-shadow ${
            fieldErrors?.full_name ? 'border-red-500/70' : 'border-[hsl(var(--border))]'
          }`}
          disabled={isPending}
        />
        {fieldErrors?.full_name && (
          <p className="text-red-400 text-xs mt-1">{fieldErrors.full_name[0]}</p>
        )}
      </div>

      {/* Contraseña */}
      <div>
        <label className="block text-sm font-medium text-[hsl(var(--foreground))] mb-1.5">
          Contraseña
        </label>
        <div className="relative">
          <input
            type={showPassword ? 'text' : 'password'}
            name="password"
            placeholder="Mínimo 8 caracteres"
            className={`w-full px-3 py-2.5 pr-10 rounded-lg border bg-[hsl(var(--surface-raised))] text-[hsl(var(--foreground))] text-sm placeholder:text-[hsl(var(--muted))] focus:outline-none focus:ring-2 focus:ring-[hsl(var(--brand))]/40 transition-shadow ${
              fieldErrors?.password ? 'border-red-500/70' : 'border-[hsl(var(--border))]'
            }`}
            disabled={isPending}
          />
          <button
            type="button"
            onClick={() => setShowPassword(v => !v)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-[hsl(var(--muted))] hover:text-[hsl(var(--foreground))] transition-colors"
            tabIndex={-1}
          >
            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
        {fieldErrors?.password && (
          <p className="text-red-400 text-xs mt-1">{fieldErrors.password[0]}</p>
        )}
      </div>

      {/* Confirmar contraseña */}
      <div>
        <label className="block text-sm font-medium text-[hsl(var(--foreground))] mb-1.5">
          Confirmar contraseña
        </label>
        <div className="relative">
          <input
            type={showConfirm ? 'text' : 'password'}
            name="password_confirm"
            placeholder="Repite tu contraseña"
            className={`w-full px-3 py-2.5 pr-10 rounded-lg border bg-[hsl(var(--surface-raised))] text-[hsl(var(--foreground))] text-sm placeholder:text-[hsl(var(--muted))] focus:outline-none focus:ring-2 focus:ring-[hsl(var(--brand))]/40 transition-shadow ${
              fieldErrors?.password_confirm ? 'border-red-500/70' : 'border-[hsl(var(--border))]'
            }`}
            disabled={isPending}
          />
          <button
            type="button"
            onClick={() => setShowConfirm(v => !v)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-[hsl(var(--muted))] hover:text-[hsl(var(--foreground))] transition-colors"
            tabIndex={-1}
          >
            {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
        {fieldErrors?.password_confirm && (
          <p className="text-red-400 text-xs mt-1">{fieldErrors.password_confirm[0]}</p>
        )}
      </div>

      {/* Error general */}
      {!state.success && state.error && !state.fieldErrors && (
        <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20">
          <p className="text-red-400 text-sm">{state.error}</p>
        </div>
      )}

      {/* Submit */}
      <button
        type="submit"
        disabled={isPending}
        className="w-full py-2.5 px-4 rounded-lg bg-[hsl(var(--brand))] text-white font-medium text-sm hover:opacity-90 active:opacity-80 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 mt-2"
      >
        {isPending ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            Creando cuenta...
          </>
        ) : (
          'Crear cuenta y entrar'
        )}
      </button>
    </form>
  )
}
