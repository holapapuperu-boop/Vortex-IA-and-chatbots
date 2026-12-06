import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createAdminClient } from '@/lib/supabase/admin'
import { requirePlatformAdmin } from '@/lib/dashboard/require-admin'
import { buildCatalogTemplate, pickTemplateKind, TEMPLATE_KINDS } from '@/lib/knowledge/template'

// Descarga de la plantilla de catálogo. Solo administradores de VORTEX (se verifica aquí además del middleware).
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await requirePlatformAdmin())) return new NextResponse('No autorizado', { status: 403 })
  const { id } = await params
  if (!z.string().uuid().safeParse(id).success) return new NextResponse('No encontrado', { status: 404 })

  const { data: org } = await createAdminClient().from('organizations').select('business_type').eq('id', id).maybeSingle()
  if (!org) return new NextResponse('No encontrado', { status: 404 })

  // ?kind=<id> permite elegir la plantilla de Excel (por ejemplo desde el constructor); sin él se deduce del rubro del negocio
  const wanted = new URL(req.url).searchParams.get('kind')
  const kind = TEMPLATE_KINDS.find((k) => k.id === wanted) ?? pickTemplateKind(org.business_type)
  const file = await buildCatalogTemplate(kind)
  return new NextResponse(new Uint8Array(file), {
    headers: {
      'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'content-disposition': `attachment; filename="plantilla-catalogo-${kind.id}.xlsx"`,
      'cache-control': 'no-store',
    },
  })
}
