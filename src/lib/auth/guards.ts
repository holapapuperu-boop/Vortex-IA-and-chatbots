import 'server-only'
import { createClient } from '@/lib/supabase/server'

/**
 * Verifica que la petición actual pertenezca a un usuario autenticado con rol `admin`.
 * Devuelve `{ supabase, user }` o `null` si no cumple.
 */
export async function requireAdmin() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) return null

  const { data: profile } = await supabase
    .from('profiles')
    .select('platform_role')
    .eq('id', user.id)
    .single()

  if (profile?.platform_role !== 'admin') return null

  return { supabase, user }
}
