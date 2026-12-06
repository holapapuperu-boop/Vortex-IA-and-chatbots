import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import type { Database } from '@/types/database'
import { callProvider, getDefaultProviderId, isProviderConfigured } from '@/lib/ai/providers'
import { getProviderMeta } from '@/lib/ai/catalog'
import { AIError } from '@/lib/ai/types'
import {
  BATCH_SIZE,
  buildEnrichSystem,
  buildEnrichUser,
  normalizeIndustry,
  parseEnrichResponse,
  type EnrichItem,
} from './enrich'
import { canEnrich } from './quality'

export interface EnrichRun {
  /** Productos que la IA revisó en esta tanda */
  processed: number
  /** Descripciones nuevas esperando aprobación */
  suggestions: number
  /** Productos que todavía faltan por revisar (se puede volver a pulsar) */
  remaining: number
  /** Productos con nombre poco claro: la IA no los toca, los completa una persona */
  needsPerson: number
  /** Texto para mostrar si algo salió mal (la tanda puede haber avanzado igual) */
  error?: string
}

/** Presupuesto de tiempo por tanda (las funciones de Vercel tienen límite de duración). */
const DEFAULT_BUDGET_MS = 38_000
const MAX_PARALLEL = 3

type Admin = ReturnType<typeof createAdminClient>

async function pendingItems(admin: Admin, orgId: string, limit: number): Promise<EnrichItem[] | null> {
  const { data, error } = await admin
    .from('catalog_items')
    .select('id, name, description, category, price')
    .eq('organization_id', orgId)
    .eq('status', 'active')
    .is('enriched_at', null)
    .order('created_at', { ascending: true })
    .limit(limit)
  if (error) {
    console.error('[enrich] leer pendientes:', error.message)
    return null
  }
  return (data ?? []).map((r) => ({ id: r.id, name: r.name, description: r.description, category: r.category, price: r.price === null ? null : Number(r.price) }))
}

async function countRemaining(admin: Admin, orgId: string): Promise<{ enrichable: number; needsPerson: number }> {
  const { data } = await admin
    .from('catalog_items')
    .select('name, description, category, price')
    .eq('organization_id', orgId)
    .eq('status', 'active')
    .is('enriched_at', null)
    .limit(2000)
  let enrichable = 0, needsPerson = 0
  for (const r of data ?? []) {
    if (canEnrich({ name: r.name, description: r.description, category: r.category, price: r.price === null ? null : Number(r.price) })) enrichable++
    else needsPerson++
  }
  return { enrichable, needsPerson }
}

/**
 * Mejora el catálogo de UN negocio con IA: sinónimos (se aplican solos) y descripciones (quedan pendientes de aprobar).
 * Trabaja por tandas dentro de un presupuesto de tiempo; si queda más, `remaining` > 0 y se puede volver a llamar.
 * No escribe en usage_records: la cuota de mensajes es del negocio y este gasto lo paga VORTEX.
 */
export async function enrichOrganizationCatalog(orgId: string, budgetMs = DEFAULT_BUDGET_MS): Promise<EnrichRun> {
  const admin = createAdminClient()
  const started = Date.now()
  const run: EnrichRun = { processed: 0, suggestions: 0, remaining: 0, needsPerson: 0 }

  const providerId = getDefaultProviderId()
  const meta = getProviderMeta(providerId)
  if (!meta || !isProviderConfigured(providerId)) {
    run.error = `Falta configurar ${meta?.label ?? 'el proveedor de IA'} (variable ${meta?.envKey ?? 'de entorno'}) en Vercel.`
    return run
  }

  const { data: org } = await admin.from('organizations').select('business_type').eq('id', orgId).maybeSingle()
  const industry = org?.business_type?.trim() || null
  const industryKey = industry ? normalizeIndustry(industry) : null

  // Vocabulario ya aprendido en otros negocios del mismo rubro (si la tabla de la 013 no existe, se ignora)
  let vocabulary: string[] = []
  if (industryKey) {
    const { data: vocab } = await admin
      .from('industry_synonyms')
      .select('term, synonyms')
      .eq('industry', industryKey)
      .order('updated_at', { ascending: false })
      .limit(30)
    vocabulary = (vocab ?? []).map((v) => `${v.term} = ${v.synonyms}`)
  }

  try {
    while (Date.now() - started < budgetMs) {
      const pool = await pendingItems(admin, orgId, BATCH_SIZE * MAX_PARALLEL * 2)
      if (pool === null) {
        run.error = 'No se pudo leer el catálogo. ¿Ya aplicaste la migración 013 en Supabase?'
        break
      }
      // Solo los que la IA puede mejorar sin inventar; los de nombre genérico se marcan como "revisados" para no insistir
      const generic = pool.filter((i) => !canEnrich(i))
      const workable = pool.filter((i) => canEnrich(i))
      if (generic.length > 0) {
        await admin.from('catalog_items').update({ enriched_at: new Date().toISOString() }).in('id', generic.map((g) => g.id))
      }
      if (workable.length === 0) break

      const batches: EnrichItem[][] = []
      for (let i = 0; i < workable.length && batches.length < MAX_PARALLEL; i += BATCH_SIZE) batches.push(workable.slice(i, i + BATCH_SIZE))

      const remainingMs = budgetMs - (Date.now() - started)
      const outcomes = await Promise.allSettled(
        batches.map((items) =>
          callProvider(providerId, {
            model: meta.defaultModel,
            system: buildEnrichSystem(),
            messages: [{ role: 'user', content: buildEnrichUser(items, industry, vocabulary) }],
            temperature: 0.2,
            maxTokens: 4096,
            signal: AbortSignal.timeout(Math.max(8_000, Math.min(remainingMs, 40_000))),
          }).then((res) => ({ items, res }))
        )
      )

      let progressed = false
      for (const o of outcomes) {
        if (o.status === 'rejected') {
          const err = o.reason
          console.error('[enrich] proveedor:', err instanceof AIError ? `${err.code} ${err.detail ?? ''}` : String(err))
          run.error = err instanceof AIError && err.code === 'not_configured'
            ? err.message
            : 'La IA no respondió bien en una parte; vuelve a pulsar para reintentar.'
          continue
        }
        const { items, res } = o.value
        const results = parseEnrichResponse(res.text, items)
        if (results.length === 0) {
          run.error = 'La IA devolvió una respuesta que no se pudo leer; vuelve a pulsar para reintentar.'
          continue
        }
        const now = new Date().toISOString()
        const learned: { industry: string; term: string; synonyms: string }[] = []
        for (const r of results) {
          const item = items.find((i) => i.id === r.id)!
          const patch: Database['public']['Tables']['catalog_items']['Update'] = { synonyms: r.synonyms, enriched_at: now }
          if (r.suggestedDescription) {
            patch.suggested_description = r.suggestedDescription
            patch.review_status = 'pending'
            run.suggestions++
          }
          const { error } = await admin.from('catalog_items').update(patch).eq('id', r.id).eq('organization_id', orgId)
          if (error) {
            console.error('[enrich] guardar:', error.message)
            run.error = 'No se pudo guardar una parte. ¿Ya aplicaste la migración 013 en Supabase?'
            continue
          }
          run.processed++
          progressed = true
          if (industryKey && r.synonyms) learned.push({ industry: industryKey, term: item.name.slice(0, 60).toLowerCase(), synonyms: r.synonyms.slice(0, 500) })
        }
        // Un producto que la IA no devolvió queda sin marcar: se reintenta en la siguiente tanda
        if (learned.length > 0) {
          await admin.from('industry_synonyms').upsert(learned, { onConflict: 'industry,term' })
        }
      }
      if (!progressed) break
    }
  } catch (err) {
    console.error('[enrich] inesperado:', err)
    run.error = 'Ocurrió un error inesperado al mejorar el catálogo.'
  }

  const left = await countRemaining(admin, orgId)
  run.remaining = left.enrichable
  run.needsPerson = left.needsPerson
  return run
}
