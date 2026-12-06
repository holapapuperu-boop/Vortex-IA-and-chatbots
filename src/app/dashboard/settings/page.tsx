import { createClient } from '@/lib/supabase/server'
import { SetupStatusCard } from '@/components/dashboard/setup-status-card'

export default async function SettingsPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null

  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single()

  return (
    <div className="p-6 space-y-6 max-w-2xl">
      <div>
        <h1 className="text-2xl font-bold">Configuración</h1>
        <p className="text-sm text-[hsl(var(--muted))] mt-1">Ajustes de la plataforma y tu cuenta</p>
      </div>

      <SetupStatusCard />

      {/* Perfil */}
      <div className="bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl p-5">
        <h2 className="font-semibold text-sm mb-4">Perfil administrador</h2>
        <div className="space-y-3 text-sm">
          <div className="flex items-center justify-between py-2 border-b border-[hsl(var(--border))]">
            <span className="text-[hsl(var(--muted))]">Nombre</span>
            <span className="font-medium">{profile?.full_name ?? '—'}</span>
          </div>
          <div className="flex items-center justify-between py-2 border-b border-[hsl(var(--border))]">
            <span className="text-[hsl(var(--muted))]">Email</span>
            <span className="font-medium">{profile?.email ?? user.email}</span>
          </div>
          <div className="flex items-center justify-between py-2">
            <span className="text-[hsl(var(--muted))]">Rol</span>
            <span className="px-2 py-0.5 rounded-full bg-[hsl(var(--brand))]/10 text-[hsl(var(--brand))] text-xs font-medium">
              Administrador
            </span>
          </div>
        </div>
      </div>

      {/* Plataforma */}
      <div className="bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl p-5">
        <h2 className="font-semibold text-sm mb-4">Plataforma</h2>
        <div className="space-y-3 text-sm">
          <div className="flex items-center justify-between py-2 border-b border-[hsl(var(--border))]">
            <span className="text-[hsl(var(--muted))]">Nombre de la app</span>
            <span className="font-medium">{process.env.NEXT_PUBLIC_APP_NAME ?? 'VORTEX Platform'}</span>
          </div>
          <div className="flex items-center justify-between py-2">
            <span className="text-[hsl(var(--muted))]">Versión</span>
            <span className="font-medium text-[hsl(var(--muted))]">0.1.0 — Fase 3</span>
          </div>
        </div>
      </div>

      <p className="text-xs text-[hsl(var(--muted))]">
        Más opciones de configuración (cambiar contraseña, notificaciones, integraciones) estarán disponibles en fases futuras.
      </p>
    </div>
  )
}
