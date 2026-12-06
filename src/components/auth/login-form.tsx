'use client'

import { useActionState } from 'react'
import { loginAction, type ActionResult } from '@/lib/auth/actions'
import { Loader2, Eye, EyeOff } from 'lucide-react'
import { useState } from 'react'

const initialState: ActionResult = { success: false, error: '' }

export function LoginForm() {
  const [state, formAction, isPending] = useActionState(loginAction, initialState)
  const [showPassword, setShowPassword] = useState(false)

  const fieldErrors = !state.success ? state.fieldErrors : undefined

  return (
    <form action={formAction} className="space-y-4">
      {/* Email */}
      <div>
        <label className="block text-sm font-medium text-[hsl(var(--foreground))] mb-1.5">
          Correo electrónico
        </label>
        <input
          type="email"
          name="email"
          placeholder="tu@email.com"
          autoComplete="email"
          className={`w-full px-3 py-2.5 rounded-lg border bg-[hsl(var(--surface-raised))] text-[hsl(var(--foreground))] text-sm placeholder:text-[hsl(var(--muted))] focus:outline-none focus:ring-2 focus:ring-[hsl(var(--brand))]/40 transition-shadow ${
            fieldErrors?.email ? 'border-red-500/70' : 'border-[hsl(var(--border))]'
          }`}
          disabled={isPending}
        />
        {fieldErrors?.email && (
          <p className="text-red-400 text-xs mt-1">{fieldErrors.email[0]}</p>
        )}
      </div>

      {/* Contraseña */}
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label className="block text-sm font-medium text-[hsl(var(--foreground))]">
            Contraseña
          </label>
          <a
            href="/auth/reset-password"
            className="text-xs text-[hsl(var(--brand))] hover:opacity-80 transition-opacity"
          >
            ¿Olvidaste tu contraseña?
          </a>
        </div>
        <div className="relative">
          <input
            type={showPassword ? 'text' : 'password'}
            name="password"
            placeholder="••••••••"
            autoComplete="current-password"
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
            Iniciando sesión...
          </>
        ) : (
          'Iniciar sesión'
        )}
      </button>
    </form>
  )
}
