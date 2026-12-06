import 'server-only'
import { createClient } from '@/lib/supabase/server'

/**
 * Quién es el usuario y para qué negocio puede activar avisos push: un miembro activo, para SU negocio; un administrador de la
 * plataforma, para el negocio que indique (por ejemplo para probar). Nunca se confía en un negocio que el navegador mande
 * sin comprobarlo.
 */
export async function resolvePushTarget(requestedOrgId?: string | null): Promise<{ userId: string; orgId: string } | null> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null
  const { data: profile } = await supabase.from('profiles').select('platform_role').eq('id', user.id).maybeSingle()
  if (profile?.platform_role === 'admin') {
    return requestedOrgId ? { userId: user.id, orgId: requestedOrgId } : null
  }
  const { data: m } = await supabase.from('organization_members').select('organization_id').eq('user_id', user.id).eq('status', 'active').limit(1).maybeSingle()
  return m ? { userId: user.id, orgId: m.organization_id } : null
}
