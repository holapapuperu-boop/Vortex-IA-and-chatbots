import 'server-only'
import { createClient } from '@/lib/supabase/server'

/** Id del administrador de VORTEX autenticado, o null. La verificación ocurre SIEMPRE en el servidor. */
export async function requirePlatformAdmin(): Promise<string | null> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null
  const { data: profile } = await supabase.from('profiles').select('platform_role').eq('id', user.id).single()
  return profile?.platform_role === 'admin' ? user.id : null
}
