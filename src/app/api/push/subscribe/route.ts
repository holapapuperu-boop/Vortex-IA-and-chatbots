import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createAdminClient } from '@/lib/supabase/admin'
import { resolvePushTarget } from '@/lib/notify/push-access'

export const dynamic = 'force-dynamic'

const body = z.object({
  organization_id: z.string().uuid().optional(),
  endpoint: z.string().url().max(1000).startsWith('https://'),
  keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(5).max(100) }),
})
const del = z.object({ organization_id: z.string().uuid().optional(), endpoint: z.string().url().max(1000) })

/** Registra (o actualiza) un dispositivo para recibir avisos push. */
export async function POST(req: Request) {
  const parsed = body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Datos inválidos' }, { status: 400 })
  const target = await resolvePushTarget(parsed.data.organization_id)
  if (!target) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

  const { error } = await createAdminClient().from('push_subscriptions').upsert(
    {
      organization_id: target.orgId,
      user_id: target.userId,
      endpoint: parsed.data.endpoint,
      p256dh: parsed.data.keys.p256dh,
      auth: parsed.data.keys.auth,
      user_agent: (req.headers.get('user-agent') ?? '').slice(0, 300) || null,
    },
    { onConflict: 'endpoint' }
  )
  if (error) {
    console.error('[push] no se pudo guardar la suscripción; ¿falta la migración 021?', error.message)
    return NextResponse.json({ error: 'No se pudo guardar. ¿Está aplicada la migración 021?' }, { status: 500 })
  }
  return NextResponse.json({ ok: true })
}

/** Quita un dispositivo (solo el del propio usuario). */
export async function DELETE(req: Request) {
  const parsed = del.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Datos inválidos' }, { status: 400 })
  const target = await resolvePushTarget(parsed.data.organization_id)
  if (!target) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
  await createAdminClient().from('push_subscriptions').delete().eq('endpoint', parsed.data.endpoint).eq('user_id', target.userId)
  return NextResponse.json({ ok: true })
}
