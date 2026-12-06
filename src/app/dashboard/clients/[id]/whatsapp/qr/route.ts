import { type NextRequest } from 'next/server'
import { createBaileysControl } from '@/lib/channels/baileys-control'
import { requirePlatformAdmin } from '@/lib/dashboard/require-admin'
import { createAdminClient } from '@/lib/supabase/admin'

// Estado de la sesión de WhatsApp del negocio (+ QR en imagen mientras espera el escaneo). SOLO administradores de VORTEX.
// El QR equivale a una llave de acceso a la cuenta de WhatsApp: nunca se cachea y nunca se expone sin sesión de administrador.
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const json = (status: number, body: unknown) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!(await requirePlatformAdmin())) return json(403, { error: 'forbidden' })
  const { id } = await ctx.params
  if (!UUID.test(id)) return json(400, { error: 'invalid_id' })
  const org = id.toLowerCase()

  const live = await createBaileysControl(process.env).status(org)
  // Lo que el servidor guardó en la base (intentos, próximo reintento, último error), para el mismo panel
  const { data } = await createAdminClient()
    .from('channel_connections')
    .select('wa_state, wa_attempts, wa_next_retry_at, last_error, display_number')
    .eq('organization_id', org)
    .eq('provider', 'baileys')
    .maybeSingle()
  return json(200, {
    state: live.ok && live.data.state !== 'none' ? live.data.state : (data?.wa_state ?? 'none'),
    qrPng: live.ok ? live.data.qrPng : null,
    user: live.ok ? live.data.user : (data?.display_number ?? null),
    attempts: data?.wa_attempts ?? 0,
    nextRetryAt: data?.wa_next_retry_at ?? null,
    lastError: data?.last_error ?? null,
    serverReachable: live.ok,
    serverError: live.ok ? null : live.error,
  })
}
