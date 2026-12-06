import { NextResponse } from 'next/server'
import { z } from 'zod'
import { isPushConfigured, sendPush } from '@/lib/notify/push'
import { resolvePushTarget } from '@/lib/notify/push-access'
import { TEST_PUSH } from '@/lib/notify/push-payload'

export const dynamic = 'force-dynamic'

/** Manda una notificación de prueba a los dispositivos del propio usuario. */
export async function POST(req: Request) {
  const parsed = z.object({ organization_id: z.string().uuid().optional() }).safeParse(await req.json().catch(() => ({})))
  if (!parsed.success) return NextResponse.json({ error: 'Datos inválidos' }, { status: 400 })
  const target = await resolvePushTarget(parsed.data.organization_id)
  if (!target) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
  if (!isPushConfigured()) return NextResponse.json({ error: 'Faltan VAPID_PUBLIC_KEY y VAPID_PRIVATE_KEY en el servidor (genéralas con npm run vapid).' }, { status: 503 })
  const r = await sendPush(target.orgId, TEST_PUSH, { userId: target.userId })
  if (r.sent === 0) return NextResponse.json({ error: 'No se pudo entregar. Activa las notificaciones en este dispositivo e inténtalo de nuevo.', ...r }, { status: 502 })
  return NextResponse.json({ ok: true, ...r })
}
