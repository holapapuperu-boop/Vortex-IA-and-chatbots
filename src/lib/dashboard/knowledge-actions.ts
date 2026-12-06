'use server'

// Carga de catálogo (Excel/CSV) y documentos (PDF/texto) para un negocio. SOLO administradores de VORTEX.
// El organization_id viene de la pantalla del admin, se valida como UUID y se comprueba que exista.
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createAdminClient } from '@/lib/supabase/admin'
import type { ActionResult } from '@/lib/auth/actions'
import { chunkText } from '@/lib/knowledge/chunk'
import { normalizeCatalogRows, type CatalogItemInput } from '@/lib/knowledge/catalog-import'
import {
  FileParseError,
  assertFileSize,
  detectFileKind,
  parseCsv,
  parsePdfText,
  parseXlsx,
} from '@/lib/knowledge/parse-file'
import { summarizeCatalog, type CatalogQuality } from '@/lib/knowledge/quality'
import { enrichOrganizationCatalog, type EnrichRun } from '@/lib/knowledge/enrich-service'
import { requirePlatformAdmin } from './require-admin'

const fail = (error: string): { success: false; error: string } => ({ success: false, error })
const uuid = z.string().uuid()
const MAX_CHUNKS_PER_DOCUMENT = 400

export interface CatalogPreview {
  mode: 'preview'
  total: number
  sample: CatalogItemInput[]
  errorCount: number
  warningCount: number
  /** Qué tan completo viene el archivo (antes de guardarlo) */
  quality: CatalogQuality
  errors: { row: number; message: string }[]
  warnings: { row: number; message: string }[]
}
export interface CatalogImported {
  mode: 'import'
  inserted: number
  updated: number
  archived: number
  warningCount: number
  /** Resultado de la mejora automática con IA (null si se desactivó) */
  enrichment: EnrichRun | null
}
export interface DocumentSaved {
  title: string
  chunks: number
}

type Scope =
  | { ok: false; error: string }
  | { ok: true; admin: ReturnType<typeof createAdminClient>; orgId: string; assistantId: string | null }

/** Valida el negocio y (si viene) el asistente. Devuelve ids limpios o un error. */
async function resolveScope(fd: FormData): Promise<Scope> {
  const orgId = uuid.safeParse(fd.get('organization_id'))
  if (!orgId.success) return { ok: false, error: 'Negocio inválido' }
  const rawAssistant = (fd.get('assistant_id') as string | null) || null
  const assistantId = rawAssistant ? uuid.safeParse(rawAssistant) : null
  if (assistantId && !assistantId.success) return { ok: false, error: 'Asistente inválido' }

  const admin = createAdminClient()
  const { data: org } = await admin.from('organizations').select('id').eq('id', orgId.data).maybeSingle()
  if (!org) return { ok: false, error: 'Negocio no encontrado' }
  if (assistantId?.success) {
    const { data: a } = await admin
      .from('assistants').select('id').eq('id', assistantId.data).eq('organization_id', orgId.data).maybeSingle()
    if (!a) return { ok: false, error: 'Ese asistente no pertenece a este negocio' }
  }
  return { ok: true, admin, orgId: orgId.data, assistantId: assistantId?.success ? assistantId.data : null }
}

function readFile(fd: FormData): File | null {
  const f = fd.get('file')
  return f instanceof File && f.size > 0 ? f : null
}

// ---------------------------------------------------------------- catálogo

export async function importCatalogAction(
  _prev: ActionResult<CatalogPreview | CatalogImported>,
  formData: FormData
): Promise<ActionResult<CatalogPreview | CatalogImported>> {
  if (!(await requirePlatformAdmin())) return fail('Solo los administradores de VORTEX pueden cargar catálogos')

  const scope = await resolveScope(formData)
  if (!scope.ok) return fail(scope.error)

  const file = readFile(formData)
  if (!file) return fail('Elige un archivo Excel (.xlsx) o CSV')
  const kind = detectFileKind(file.name, file.type)
  if (kind !== 'xlsx' && kind !== 'csv') return fail('El catálogo debe ser un archivo .xlsx o .csv')

  let rows: unknown[][]
  try {
    assertFileSize(file.size)
    rows = kind === 'xlsx' ? await parseXlsx(Buffer.from(await file.arrayBuffer())) : parseCsv(await file.text())
  } catch (err) {
    return fail(err instanceof FileParseError ? err.message : 'No pude leer el archivo')
  }

  const result = normalizeCatalogRows(rows)
  if (result.items.length === 0) {
    return fail(result.errors[0]?.message ?? 'No encontré productos en el archivo')
  }

  const intent = formData.get('intent') === 'import' ? 'import' : 'preview'
  if (intent === 'preview') {
    return {
      success: true,
      data: {
        mode: 'preview',
        total: result.items.length,
        sample: result.items.slice(0, 8),
        errorCount: result.errors.length,
        warningCount: result.warnings.length,
        quality: summarizeCatalog(result.items),
        errors: result.errors.slice(0, 20),
        warnings: result.warnings.slice(0, 20),
      },
    }
  }

  const replace = formData.get('replace') === 'on'
  const { data, error } = await scope.admin.rpc('vx_upsert_catalog_items', {
    p_organization_id: scope.orgId,
    p_assistant_id: scope.assistantId,
    p_items: result.items as unknown as import('@/types/database').Json,
    p_replace: replace,
  })
  if (error || !data?.[0]) {
    console.error('[catalogo] importación:', error?.message)
    return fail('No se pudo guardar el catálogo. ¿Ya aplicaste la migración 010 en Supabase?')
  }

  // Mejora automática con IA (sinónimos y descripciones sugeridas). Si falla, la importación ya quedó guardada.
  let enrichment: EnrichRun | null = null
  if (formData.get('enrich') === 'on') {
    try {
      enrichment = await enrichOrganizationCatalog(scope.orgId, 30_000)
    } catch (err) {
      console.error('[catalogo] mejora automática:', err)
    }
  }

  revalidatePath(`/dashboard/clients/${scope.orgId}/knowledge`)
  revalidatePath('/dashboard/review')
  return {
    success: true,
    data: { mode: 'import', ...data[0], warningCount: result.warnings.length, enrichment },
  }
}

export async function deleteCatalogItemAction(formData: FormData): Promise<void> {
  if (!(await requirePlatformAdmin())) return
  const orgId = uuid.safeParse(formData.get('organization_id'))
  const itemId = uuid.safeParse(formData.get('item_id'))
  if (!orgId.success || !itemId.success) return
  // Se archiva (no se borra): se puede recuperar re-importando
  await createAdminClient()
    .from('catalog_items')
    .update({ status: 'archived' })
    .eq('id', itemId.data)
    .eq('organization_id', orgId.data)
  revalidatePath(`/dashboard/clients/${orgId.data}/knowledge`)
}

// -------------------------------------------------------------- documentos

export async function uploadDocumentAction(
  _prev: ActionResult<DocumentSaved>,
  formData: FormData
): Promise<ActionResult<DocumentSaved>> {
  const adminId = await requirePlatformAdmin()
  if (!adminId) return fail('Solo los administradores de VORTEX pueden cargar documentos')

  const scope = await resolveScope(formData)
  if (!scope.ok) return fail(scope.error)

  const file = readFile(formData)
  const pasted = ((formData.get('text') as string | null) ?? '').trim()
  if (!file && !pasted) return fail('Sube un PDF o pega el texto')

  let title = ((formData.get('title') as string | null) ?? '').trim().slice(0, 200)
  let text: string
  let sourceType: 'file' | 'text'
  let fileName: string | null = null
  let mime: string | null = null

  try {
    if (file) {
      if (detectFileKind(file.name, file.type) !== 'pdf') return fail('Por ahora los documentos deben ser PDF (con texto). Para Excel usa "Catálogo".')
      assertFileSize(file.size)
      text = await parsePdfText(Buffer.from(await file.arrayBuffer()))
      sourceType = 'file'
      fileName = file.name.slice(0, 200)
      mime = 'application/pdf'
      title ||= file.name.replace(/\.pdf$/i, '')
    } else {
      text = pasted.slice(0, 200_000)
      sourceType = 'text'
      if (!title) return fail('Ponle un título al texto')
    }
  } catch (err) {
    return fail(err instanceof FileParseError ? err.message : 'No pude leer el documento')
  }

  const chunks = chunkText(text)
  if (chunks.length === 0) return fail('El documento no tiene texto')
  if (chunks.length > MAX_CHUNKS_PER_DOCUMENT) {
    return fail(`El documento es muy largo (${chunks.length} partes; máximo ${MAX_CHUNKS_PER_DOCUMENT}). Divídelo en varios.`)
  }

  const { admin, orgId, assistantId } = scope
  const { data: doc, error: docError } = await admin
    .from('knowledge_documents')
    .insert({
      organization_id: orgId, assistant_id: assistantId, title, source_type: sourceType,
      file_name: fileName, mime_type: mime, status: 'processing', char_count: text.length, created_by: adminId,
    })
    .select('id')
    .single()
  if (docError || !doc) {
    console.error('[documentos] insert:', docError?.message)
    return fail('No se pudo guardar el documento. ¿Ya aplicaste la migración 010 en Supabase?')
  }

  for (let i = 0; i < chunks.length; i += 100) {
    const batch = chunks.slice(i, i + 100).map((content, j) => ({
      document_id: doc.id, organization_id: orgId, assistant_id: assistantId, chunk_index: i + j, content,
    }))
    const { error } = await admin.from('knowledge_chunks').insert(batch)
    if (error) {
      console.error('[documentos] chunks:', error.message)
      await admin.from('knowledge_documents').update({ status: 'failed', error: 'No se pudo guardar el contenido' }).eq('id', doc.id)
      return fail('No se pudo guardar el contenido del documento')
    }
  }

  await admin.from('knowledge_documents').update({ status: 'ready' }).eq('id', doc.id)
  revalidatePath(`/dashboard/clients/${orgId}/knowledge`)
  return { success: true, data: { title, chunks: chunks.length } }
}

export async function archiveDocumentAction(formData: FormData): Promise<void> {
  if (!(await requirePlatformAdmin())) return
  const orgId = uuid.safeParse(formData.get('organization_id'))
  const docId = uuid.safeParse(formData.get('document_id'))
  if (!orgId.success || !docId.success) return
  await createAdminClient()
    .from('knowledge_documents')
    .update({ status: 'archived' })
    .eq('id', docId.data)
    .eq('organization_id', orgId.data)
  revalidatePath(`/dashboard/clients/${orgId.data}/knowledge`)
}
