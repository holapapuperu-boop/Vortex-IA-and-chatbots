import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Estado del servicio para vigilancia (UptimeRobot, Vercel, etc.).
 * Solo responde "ok" o "degraded": nunca revela qué variable falta ni detalles internos (eso va al registro del servidor).
 */
export async function GET() {
  const headers = { 'Cache-Control': 'no-store' }
  try {
    const { error } = await createAdminClient().from('plans').select('id').limit(1)
    if (error) throw new Error(error.message)
    return NextResponse.json({ status: 'ok' }, { headers })
  } catch (err) {
    console.error('[health] degradado:', err instanceof Error ? err.message : err)
    return NextResponse.json({ status: 'degraded' }, { status: 503, headers })
  }
}
