import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import type { RetrievedContext } from '@/lib/ai/prompt'
import { isBroadQuestion } from './broad'

const CATALOG_LIMIT = 8
const PASSAGE_LIMIT = 5
const OVERVIEW_LIMIT = 40
/** Si el negocio tiene este número de productos o menos, el asistente los ve TODOS en cada pregunta. */
const SMALL_CATALOG = 40

/**
 * Busca los productos y fragmentos de documentos relevantes a la pregunta, SIEMPRE dentro de un solo
 * negocio (organization_id lo resuelve el servidor, nunca el navegador). Si las tablas aún no existen
 * (migración 010 sin aplicar) devuelve null y el asistente responde solo con su conocimiento.
 */
export async function retrieveContext(
  orgId: string,
  assistantId: string,
  question: string
): Promise<RetrievedContext | null> {
  const q = question.trim().slice(0, 500)
  if (!q) return null
  const admin = createAdminClient()

  const [total, items, passages] = await Promise.all([
    admin
      .from('catalog_items')
      .select('*', { count: 'exact', head: true })
      .eq('organization_id', orgId)
      .eq('status', 'active')
      .or(`assistant_id.is.null,assistant_id.eq.${assistantId}`),
    admin.rpc('search_catalog_items', {
      p_organization_id: orgId,
      p_assistant_id: assistantId,
      p_question: q,
      p_limit: CATALOG_LIMIT,
    }),
    admin.rpc('search_knowledge_chunks', {
      p_organization_id: orgId,
      p_assistant_id: assistantId,
      p_question: q,
      p_limit: PASSAGE_LIMIT,
    }),
  ])

  if (total.error || items.error || passages.error) {
    console.error('[retrieve]', total.error?.message ?? items.error?.message ?? passages.error?.message)
    return null
  }

  const matched = items.data ?? []
  type Row = { sku: string | null; name: string; description: string | null; category: string | null; price: number | null; currency: string; available: boolean; synonyms?: string | null }
  let rows: Row[] = matched
  let overview = false
  // Pregunta general o sin coincidencias: dar un resumen del catálogo (el asistente decide si sirve)
  const isSmall = (total.count ?? 0) > 0 && (total.count ?? 0) <= SMALL_CATALOG
  if ((isSmall || matched.length === 0 || isBroadQuestion(q)) && (total.count ?? 0) > 0) {
    const base = () =>
      admin
        .from('catalog_items')
        .select('sku, name, description, category, price, currency, available, synonyms')
        .eq('organization_id', orgId)
        .eq('status', 'active')
        .or(`assistant_id.is.null,assistant_id.eq.${assistantId}`)
        .order('name', { ascending: true })
        .limit(OVERVIEW_LIMIT)
    let all = await base()
    if (all.error) {
      // Migración 013 sin aplicar (no existe `synonyms`): se pide lo de siempre
      all = (await admin
        .from('catalog_items')
        .select('sku, name, description, category, price, currency, available')
        .eq('organization_id', orgId)
        .eq('status', 'active')
        .or(`assistant_id.is.null,assistant_id.eq.${assistantId}`)
        .order('name', { ascending: true })
        .limit(OVERVIEW_LIMIT)) as unknown as typeof all
    }
    if (!all.error && all.data && all.data.length > 0) {
      rows = all.data as Row[]
      overview = true
    }
  }

  return {
    catalogTotal: total.count ?? 0,
    overview,
    catalog: rows.map((i) => ({
      sku: i.sku,
      name: i.name,
      description: i.description,
      category: i.category,
      price: i.price === null ? null : Number(i.price),
      currency: i.currency,
      available: i.available,
      synonyms: i.synonyms ?? null,
    })),
    passages: (passages.data ?? []).map((p) => ({ title: p.title, content: p.content })),
  }
}
