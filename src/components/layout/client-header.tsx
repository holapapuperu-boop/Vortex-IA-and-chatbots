'use client'

import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'
import { useTheme } from '@/components/providers/theme-provider'
import { Moon, Sun, LogOut, User } from 'lucide-react'
import { PushToggle } from '@/components/notify/push-toggle'
import type { Database } from '@/types/database'

type Profile = Database['public']['Tables']['profiles']['Row']
type Organization = Database['public']['Tables']['organizations']['Row']

interface ClientHeaderProps {
  profile: Profile
  organization: Organization | null
  /** Llave pública VAPID para los avisos push (null = sin configurar) */
  pushKey?: string | null
}

export function ClientHeader({ profile, pushKey = null }: ClientHeaderProps) {
  const router = useRouter()
  const { theme, setTheme } = useTheme()

  async function handleLogout() {
    const supabase = createClient()
    await supabase.auth.signOut()
    router.push('/auth/login')
    router.refresh()
  }

  return (
    <header className="no-print h-16 flex items-center justify-between pl-14 pr-4 sm:pr-6 lg:px-6 border-b border-black/[0.06] dark:border-white/[0.07] bg-white/70 dark:bg-[#0A0A0C]/80 backdrop-blur-xl flex-shrink-0">
      <div />

      <div className="flex items-center gap-2.5">
        <PushToggle publicKey={pushKey} />
        <button
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          className="w-8 h-8 rounded-lg border border-black/[0.08] dark:border-white/[0.08] bg-white/[0.02] flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:border-rose-500/40 transition-colors"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        <div className="flex items-center gap-2 pl-2.5 border-l border-black/[0.08] dark:border-white/[0.08]">
          <div className="w-7 h-7 rounded-full bg-zinc-100 dark:bg-[#18181B] border border-black/[0.06] dark:border-white/[0.08] flex items-center justify-center">
            <User className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400" />
          </div>
          <span className="text-sm font-medium text-zinc-800 dark:text-zinc-200">{profile.full_name ?? profile.email}</span>
        </div>

        <button
          onClick={handleLogout}
          className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-rose-400 transition-colors"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </div>
    </header>
  )
}
