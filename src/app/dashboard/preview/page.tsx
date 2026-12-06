import Link from 'next/link'
import { Eye } from 'lucide-react'
import { AdminOverview } from '@/components/dashboard/admin-overview'
import { PreviewTransition } from '@/components/motion/motion-primitives'
import { ClientOverview } from '@/components/portal/client-overview'
import { demoAdminStats, demoClientStats } from '@/lib/analytics/demo'

export default async function PreviewPage({ searchParams }: { searchParams: Promise<{ vista?: string }> }) {
  const { vista } = await searchParams
  const asAdmin = vista === 'admin'

  return (
    <div className="space-y-6">
      <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/20 bg-amber-500/[0.07] px-5 py-3 backdrop-blur-xl">
        <p className="flex items-center gap-2 text-sm text-amber-400">
          <Eye className="h-4 w-4 shrink-0" />
          Vista previa con datos de ejemplo. Así se ve {asAdmin ? 'tu panel con clientes activos' : 'el portal para un cliente con su asistente funcionando'}.
        </p>
        <nav className="flex gap-1 rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-white/80 dark:bg-[#111114] p-1 text-sm">
          <Link
            href="/dashboard/preview"
            className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-all ${
              !asAdmin
                ? 'bg-[#F43F5E] text-white shadow-[0_0_14px_rgba(244,63,94,0.28)]'
                : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
            }`}
          >
            Vista del cliente
          </Link>
          <Link
            href="/dashboard/preview?vista=admin"
            className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-all ${
              asAdmin
                ? 'bg-[#F43F5E] text-white shadow-[0_0_14px_rgba(244,63,94,0.28)]'
                : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
            }`}
          >
            Vista del administrador
          </Link>
        </nav>
      </div>

      <PreviewTransition viewKey={asAdmin ? 'admin' : 'client'}>
        {asAdmin ? <AdminOverview stats={demoAdminStats()} demo /> : <ClientOverview stats={demoClientStats()} demo />}
      </PreviewTransition>
    </div>
  )
}
