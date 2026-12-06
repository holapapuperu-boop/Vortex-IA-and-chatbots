import { LoginForm } from '@/components/auth/login-form'
import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Iniciar sesión',
}

export default function LoginPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[hsl(var(--background))] p-4">
      <div className="w-full max-w-md space-y-8">
        {/* Logo */}
        <div className="text-center">
          <div className="inline-flex items-center gap-2 mb-6">
            <div className="w-8 h-8 rounded-lg bg-[hsl(var(--brand))] flex items-center justify-center">
              <span className="text-white font-bold text-sm">V</span>
            </div>
            <span className="text-xl font-bold tracking-tight">VORTEX</span>
          </div>
          <h1 className="text-2xl font-semibold">Bienvenido</h1>
          <p className="text-sm text-[hsl(var(--muted))] mt-1">
            Ingresa a tu cuenta para continuar
          </p>
        </div>

        <LoginForm />
      </div>
    </div>
  )
}
