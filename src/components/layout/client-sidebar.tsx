'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  LayoutDashboard,
  Bot,
  MessageSquare,
  Calendar,
  BookOpen,
  CreditCard,
  ChevronRight,
  Inbox,
} from 'lucide-react'
import type { Database } from '@/types/database'

type Organization = Database['public']['Tables']['organizations']['Row']

const navItems = [
  { href: '/portal', label: 'Inicio', icon: LayoutDashboard },
  { href: '/portal/assistant', label: 'Mi asistente', icon: Bot },
  { href: '/portal/knowledge', label: 'Conocimiento', icon: BookOpen },
  { href: '/portal/conversations', label: 'Conversaciones', icon: MessageSquare },
  { href: '/portal/leads', label: 'Solicitudes', icon: Inbox },
  { href: '/portal/appointments', label: 'Citas', icon: Calendar },
  { href: '/portal/subscription', label: 'Suscripción', icon: CreditCard },
]

interface ClientSidebarProps {
  organization: Organization | null
  /** Solicitudes sin atender (se muestra como globo en "Solicitudes") */
  newLeads?: number
  /** Conversaciones de WhatsApp que el asistente no pudo atender (globo en "Conversaciones") */
  pendingChats?: number
}

export function ClientSidebar({ organization, newLeads = 0, pendingChats = 0 }: ClientSidebarProps) {
  const pathname = usePathname()

  return (
    <aside className="w-60 flex-shrink-0 border-r border-black/[0.06] dark:border-white/[0.07] bg-white/80 dark:bg-[#09090B]/80 backdrop-blur-xl flex flex-col">
      {/* Logo + org name */}
      <div className="h-16 flex items-center px-4 border-b border-black/[0.06] dark:border-white/[0.07]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#F43F5E] to-[#9F1239] flex items-center justify-center flex-shrink-0 shadow-[0_0_16px_rgba(244,63,94,0.28)]">
            <span className="text-white font-bold text-xs tracking-tight">V</span>
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold tracking-tight leading-none truncate text-zinc-900 dark:text-white">
              {organization?.name ?? 'Mi negocio'}
            </p>
            <p className="text-[10px] text-zinc-500 dark:text-zinc-400 leading-none mt-1">Portal cliente</p>
          </div>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto py-4 px-2.5">
        <div className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon
            const isActive = pathname === item.href || (item.href !== '/portal' && pathname.startsWith(item.href))
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm transition-all border ${
                  isActive
                    ? 'bg-rose-500/10 text-rose-500 dark:text-rose-400 border-rose-500/20 font-medium'
                    : 'border-transparent text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.04]'
                }`}
              >
                <Icon className="w-4 h-4 flex-shrink-0" />
                <span className="flex-1">{item.label}</span>
                {item.href === '/portal/leads' && newLeads > 0 && (
                  <span
                    aria-label={`${newLeads} solicitudes sin atender`}
                    className="min-w-[1.25rem] h-5 px-1.5 rounded-full bg-[#F43F5E] text-white text-[10px] font-mono font-semibold tabular-nums flex items-center justify-center"
                  >
                    {newLeads > 99 ? '99+' : newLeads}
                  </span>
                )}
                {item.href === '/portal/conversations' && pendingChats > 0 && (
                  <span
                    aria-label={`${pendingChats} conversaciones sin atender`}
                    className="min-w-[1.25rem] h-5 px-1.5 rounded-full bg-amber-500 text-black text-[10px] font-mono font-semibold tabular-nums flex items-center justify-center"
                  >
                    {pendingChats > 99 ? '99+' : pendingChats}
                  </span>
                )}
                {isActive && <ChevronRight className="w-3.5 h-3.5 opacity-80" />}
              </Link>
            )
          })}
        </div>
      </nav>
    </aside>
  )
}
