import { Suspense } from 'react'
import { InviteForm } from '@/components/auth/invite-form'
import { verifyInvitationToken } from '@/lib/auth/actions'

interface InvitePageProps {
  searchParams: Promise<{ token?: string }>
}

export default async function InvitePage({ searchParams }: InvitePageProps) {
  const { token } = await searchParams

  if (!token) {
    return <InviteError message="Enlace de invitación inválido. Solicita uno nuevo al administrador." />
  }

  const result = await verifyInvitationToken(token)

  if (!result.success) {
    return <InviteError message={result.error} />
  }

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
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[hsl(var(--brand))]/10 text-[hsl(var(--brand))] text-sm font-medium mb-4">
              <span className="w-2 h-2 rounded-full bg-[hsl(var(--brand))]" />
              Invitación válida
            </div>
            <h1 className="text-2xl font-bold text-[hsl(var(--foreground))]">
              Crea tu cuenta
            </h1>
            <p className="text-[hsl(var(--muted))] text-sm mt-1">
              Fuiste invitado a unirte a{' '}
              <span className="font-semibold text-[hsl(var(--foreground))]">
                {result.data!.organizationName}
              </span>
            </p>
          </div>

          <Suspense fallback={null}>
            <InviteForm
              token={token}
              email={result.data!.email}
              organizationName={result.data!.organizationName}
            />
          </Suspense>
        </div>

        <p className="text-center text-xs text-[hsl(var(--muted))] mt-6">
          VORTEX Platform · Plataforma privada
        </p>
      </div>
    </div>
  )
}

function InviteError({ message }: { message: string }) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[hsl(var(--background))] px-4">
      <div className="w-full max-w-md text-center">
        <div className="flex justify-center mb-6">
          <div className="w-12 h-12 rounded-xl bg-[hsl(var(--brand))] flex items-center justify-center">
            <span className="text-white font-bold text-xl">V</span>
          </div>
        </div>
        <div className="bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-2xl p-8">
          <div className="w-12 h-12 rounded-full bg-red-500/10 flex items-center justify-center mx-auto mb-4">
            <span className="text-red-400 text-xl">✕</span>
          </div>
          <h2 className="text-lg font-semibold mb-2">Invitación no válida</h2>
          <p className="text-[hsl(var(--muted))] text-sm">{message}</p>
        </div>
      </div>
    </div>
  )
}
