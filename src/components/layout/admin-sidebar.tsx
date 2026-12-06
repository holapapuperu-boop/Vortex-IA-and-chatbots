'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  LayoutDashboard,
  Building2,
  Inbox,
  ClipboardCheck,
  Mail,
  Users,
  CreditCard,
  Bot,
  Wallet,
  Eye,
  Settings,
  ChevronRight,
} from 'lucide-react'

const navItems = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/dashboard/clients', label: 'Clientes', icon: Building2 },
  { href: '/dashboard/leads', label: 'Solicitudes', icon: Inbox },
  { href: '/dashboard/review', label: 'Calidad de datos', icon: ClipboardCheck },
  { href: '/dashboard/invitations', label: 'Invitaciones', icon: Mail },
  { href: '/dashboard/users', label: 'Usuarios', icon: Users },
  { href: '/dashboard/billing', label: 'Cobros', icon: Wallet },
  { href: '/dashboard/plans', label: 'Planes', icon: CreditCard },
  { href: '/dashboard/ai', label: 'Motor IA', icon: Bot },
  { href: '/dashboard/preview', label: 'Vista demo', icon: Eye },
  { href: '/dashboard/settings', label: 'Configuración', icon: Settings },
]

export function AdminSidebar({ reviewCount = 0 }: { reviewCount?: number }) {
  const pathname = usePathname()

  return (
    <aside className="w-60 flex-shrink-0 border-r border-black/[0.06] dark:border-white/[0.07] bg-white/80 dark:bg-[#09090B]/80 backdrop-blur-xl flex flex-col">
      {/* Logo */}
      <div className="h-16 flex items-center px-4 border-b border-black/[0.06] dark:border-white/[0.07]">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#F43F5E] to-[#9F1239] flex items-center justify-center flex-shrink-0 shadow-[0_0_16px_rgba(244,63,94,0.28)]">
            <span className="text-white font-bold text-xs tracking-tight">V</span>
          </div>
          <div>
            <p className="text-sm font-semibold tracking-tight leading-none text-zinc-900 dark:text-white">VORTEX</p>
            <p className="text-[10px] text-zinc-500 dark:text-zinc-400 leading-none mt-1">Platform</p>
          </div>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto py-4 px-2.5">
        <div className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon
            const isActive = pathname === item.href || (item.href !== '/dashboard' && pathname.startsWith(item.href))
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm transition-all group border ${
                  isActive
                    ? 'bg-rose-500/10 text-rose-500 dark:text-rose-400 border-rose-500/20 font-medium'
                    : 'border-transparent text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.04]'
                }`}
              >
                <Icon className="w-4 h-4 flex-shrink-0" />
                <span className="flex-1">{item.label}</span>
                {item.href === '/dashboard/review' && reviewCount > 0 && (
                  <span className="min-w-5 h-5 px-1.5 rounded-full bg-[#F43F5E] text-white text-[10px] font-mono font-semibold tabular-nums flex items-center justify-center">
                    {reviewCount > 99 ? '99+' : reviewCount}
                  </span>
                )}
                {isActive && <ChevronRight className="w-3.5 h-3.5 opacity-80" />}
              </Link>
            )
          })}
        </div>
      </nav>

      {/* Admin badge */}
      <div className="p-3 border-t border-black/[0.06] dark:border-white/[0.07]">
        <div className="rounded-xl bg-rose-500/10 border border-rose-500/20 px-3 py-2">
          <p className="text-xs text-rose-500 dark:text-rose-400 font-medium">Panel Administrador</p>
        </div>
      </div>
    </aside>
  )
}
