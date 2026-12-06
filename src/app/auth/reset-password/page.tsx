import { ResetPasswordForm } from '@/components/auth/reset-password-form'

export default function ResetPasswordPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[hsl(var(--background))] px-4">
      <div className="w-full max-w-md">
        {/* Logo */}
        <div className="flex justify-center mb-8">
          <div className="w-12 h-12 rounded-xl bg-[hsl(var(--brand))] flex items-center justify-center shadow-lg">
            <span className="text-white font-bold text-xl">V</span>
          </div>
        </div>

        {/* Card */}
        <div className="bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-2xl p-8">
          <div className="mb-6">
            <h1 className="text-2xl font-bold text-[hsl(var(--foreground))]">
              Recuperar contraseña
            </h1>
            <p className="text-[hsl(var(--muted))] text-sm mt-1">
              Te enviaremos un enlace a tu correo para restablecer tu contraseña
            </p>
          </div>

          <ResetPasswordForm />

          <div className="mt-6 text-center">
            <a
              href="/auth/login"
              className="text-sm text-[hsl(var(--muted))] hover:text-[hsl(var(--foreground))] transition-colors"
            >
              ← Volver al inicio de sesión
            </a>
          </div>
        </div>

        <p className="text-center text-xs text-[hsl(var(--muted))] mt-6">
          VORTEX Platform · Plataforma privada
        </p>
      </div>
    </div>
  )
}
