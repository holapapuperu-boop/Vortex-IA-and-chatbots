import { notFound } from 'next/navigation'
import Link from 'next/link'
import { FileText, Trash2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { CatalogImportForm } from '@/components/dashboard/catalog-import-form'
import { DocumentUploadForm } from '@/components/dashboard/document-upload-form'
import { archiveDocumentAction, deleteCatalogItemAction } from '@/lib/dashboard/knowledge-actions'
import { formatPrice } from '@/lib/ai/prompt'
import { answerUnansweredAction, setUnansweredStatusAction } from '@/lib/dashboard/unanswered-actions'
import { SelfTest } from '@/components/dashboard/self-test'
import { CatalogQuality, type QualityRow } from '@/components/dashboard/catalog-quality'

// Subir y procesar un PDF o Excel puede tardar unos segundos (límite según tu plan de Vercel).
export const maxDuration = 60

interface Props {
  params: Promise<{ id: string }>
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const SHOWN = 50

export default async function AdminKnowledgePage({ params }: Props) {
  const { id } = await params
  if (!UUID_RE.test(id)) notFound()

  const supabase = await createClient()
  const { data: org } = await supabase.from('organizations').select('id, name').eq('id', id).maybeSingle()
  if (!org) notFound()

  const [assistantsRes, catalogRes, catalogCount, docsRes, unansweredRes, qualityRes] = await Promise.all([
    supabase.from('assistants').select('id, name').eq('organization_id', id).order('created_at'),
    supabase.from('catalog_items').select('id, sku, name, category, price, currency, available')
      .eq('organization_id', id).eq('status', 'active').order('name').limit(SHOWN),
    supabase.from('catalog_items').select('*', { count: 'exact', head: true }).eq('organization_id', id).eq('status', 'active'),
    supabase.from('knowledge_documents').select('id, title, source_type, status, char_count, created_at')
      .eq('organization_id', id).neq('status', 'archived').order('created_at', { ascending: false }),
    supabase.from('unanswered_questions').select('id, question, reason, created_at')
      .eq('organization_id', id).eq('status', 'open').order('created_at', { ascending: false }).limit(30),
    supabase.from('catalog_items').select('id, name, description, category, price, suggested_description, review_status, enriched_at')
      .eq('organization_id', id).eq('status', 'active').limit(2000),
  ])
  // Si falta la migración 013 no existen esas columnas: se avisa y el resto de la página sigue funcionando
  const missingEnrichment = !!qualityRes.error && !catalogRes.error
  const qualityRows: QualityRow[] = (qualityRes.data ?? []).map((r) => ({ ...r, price: r.price === null ? null : Number(r.price) }))
  const unanswered = unansweredRes.data ?? []

  // Si falta la migración 010 las tablas no existen: se explica en vez de romper la página
  const missingTables = !!(catalogRes.error || docsRes.error)
  const assistants = assistantsRes.data ?? []
  const items = catalogRes.data ?? []
  const docs = docsRes.data ?? []
  const total = catalogCount.count ?? 0
  const card = 'bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl p-6'

  return (
    <div className="p-6 max-w-4xl space-y-6">
      <div>
        <Link href={`/dashboard/clients/${org.id}`} className="text-sm text-[hsl(var(--muted))] hover:text-[hsl(var(--foreground))] transition-colors">
          ← {org.name}
        </Link>
        <h1 className="text-2xl font-bold mt-2">Catálogo y documentos</h1>
        <p className="text-sm text-[hsl(var(--muted))] mt-1">
          Lo que cargues aquí lo consultan los asistentes de {org.name}: solo traen lo relacionado con cada pregunta.
        </p>
      </div>

      {missingTables && (
        <div className="p-3 rounded-lg bg-yellow-500/10 border border-yellow-500/20 text-xs text-yellow-300">
          Faltan las tablas de catálogo y documentos. Aplica la migración <code>010_advanced_knowledge.sql</code> en
          Supabase (SQL Editor) y recarga esta página.
        </div>
      )}

      {missingEnrichment && (
        <div className="p-3 rounded-lg bg-yellow-500/10 border border-yellow-500/20 text-xs text-yellow-300">
          Para mejorar el catálogo con IA aplica la migración <code>013_catalog_enrichment.sql</code> en Supabase (SQL Editor) y recarga.
        </div>
      )}

      <CatalogQuality organizationId={org.id} rows={qualityRows} />

      {total > 0 && assistants.length > 0 && <SelfTest organizationId={org.id} assistants={assistants} />}

      {unanswered.length > 0 && (
        <section className={card}>
          <h2 className="font-semibold mb-1">Preguntas que el asistente no supo contestar ({unanswered.length})</h2>
          <p className="text-sm text-[hsl(var(--muted))] mb-4">
            Agrega esa información al catálogo o a un documento y márcalas como resueltas. Así el asistente mejora con el uso real.
          </p>
          <ul className="space-y-2">
            {unanswered.map((u) => (
              <li key={u.id} className="flex flex-wrap items-center gap-2 text-sm border border-[hsl(var(--border))] rounded-lg p-3">
                <span className="flex-1 min-w-0 break-words">“{u.question}”</span>
                <span className="text-xs text-[hsl(var(--muted))]">
                  {new Date(u.created_at).toLocaleDateString('es-SV', { day: '2-digit', month: 'short' })}
                </span>
                <form action={setUnansweredStatusAction} className="flex gap-2">
                  <input type="hidden" name="id" value={u.id} />
                  <button name="status" value="resolved" className="px-2.5 py-1 rounded-lg border border-[hsl(var(--border))] text-xs hover:bg-[hsl(var(--surface-raised))]">Ya la agregué</button>
                  <button name="status" value="ignored" className="px-2.5 py-1 rounded-lg text-xs text-[hsl(var(--muted))] hover:text-[hsl(var(--foreground))]">Ignorar</button>
                </form>
                <details className="w-full">
                  <summary className="cursor-pointer text-xs text-[hsl(var(--brand))] hover:underline">Responder y agregar al conocimiento</summary>
                  <form action={answerUnansweredAction} className="mt-2 space-y-2">
                    <input type="hidden" name="id" value={u.id} />
                    <div className="flex flex-wrap gap-4 text-xs">
                      <label className="flex items-center gap-1.5"><input type="radio" name="kind" value="product" defaultChecked /> Es un producto o servicio</label>
                      <label className="flex items-center gap-1.5"><input type="radio" name="kind" value="info" /> Es información (horario, política, pregunta frecuente)</label>
                    </div>
                    <input name="title" required maxLength={200} defaultValue={u.question.slice(0, 200)} placeholder="Nombre o título" className="w-full px-2.5 py-1.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--surface-raised))] text-sm" />
                    <textarea name="content" rows={3} maxLength={4000} placeholder="Descripción o respuesta (obligatoria si es información)" className="w-full px-2.5 py-1.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--surface-raised))] text-sm" />
                    <input name="price" maxLength={20} placeholder="Precio (solo productos, opcional)" className="w-full px-2.5 py-1.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--surface-raised))] text-sm" />
                    <button className="px-3 py-1.5 rounded-lg bg-[hsl(var(--brand))] text-white text-xs font-medium hover:opacity-90">Guardar y marcar como resuelta</button>
                  </form>
                </details>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className={card}>
        <h2 className="font-semibold mb-1">Catálogo ({total})</h2>
        <p className="text-sm text-[hsl(var(--muted))] mb-4">Productos o servicios con precio y disponibilidad.</p>
        <CatalogImportForm organizationId={org.id} assistants={assistants} />

        {items.length > 0 && (
          <div className="mt-6 overflow-x-auto rounded-lg border border-[hsl(var(--border))]">
            <table className="w-full text-sm">
              <thead className="bg-[hsl(var(--surface-raised))] text-left text-xs">
                <tr><th className="p-2">Producto</th><th className="p-2">Código</th><th className="p-2">Categoría</th><th className="p-2">Precio</th><th className="p-2">Estado</th><th className="p-2" /></tr>
              </thead>
              <tbody>
                {items.map((it) => (
                  <tr key={it.id} className="border-t border-[hsl(var(--border))]">
                    <td className="p-2">{it.name}</td>
                    <td className="p-2">{it.sku ?? '—'}</td>
                    <td className="p-2">{it.category ?? '—'}</td>
                    <td className="p-2">{formatPrice(it.price === null ? null : Number(it.price), it.currency)}</td>
                    <td className="p-2">{it.available ? 'Disponible' : 'Agotado'}</td>
                    <td className="p-2 text-right">
                      <form action={deleteCatalogItemAction}>
                        <input type="hidden" name="organization_id" value={org.id} />
                        <input type="hidden" name="item_id" value={it.id} />
                        <button type="submit" title="Archivar" aria-label={`Archivar ${it.name}`} className="text-[hsl(var(--muted))] hover:text-red-400">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {total > SHOWN && <p className="p-2 text-xs text-[hsl(var(--muted))]">Mostrando {SHOWN} de {total}.</p>}
          </div>
        )}
      </section>

      <section className={card}>
        <h2 className="font-semibold mb-1">Documentos ({docs.length})</h2>
        <p className="text-sm text-[hsl(var(--muted))] mb-4">Políticas, preguntas frecuentes, menús… en PDF o texto.</p>
        <DocumentUploadForm organizationId={org.id} assistants={assistants} />

        {docs.length > 0 && (
          <ul className="mt-6 divide-y divide-[hsl(var(--border))] rounded-lg border border-[hsl(var(--border))]">
            {docs.map((d) => (
              <li key={d.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                <FileText className="w-4 h-4 text-[hsl(var(--muted))]" />
                <span className="flex-1 truncate">{d.title}</span>
                <span className="text-xs text-[hsl(var(--muted))]">
                  {d.status === 'ready' ? `${d.char_count.toLocaleString('es-SV')} caracteres` : d.status === 'failed' ? 'Falló' : 'Procesando'}
                </span>
                <form action={archiveDocumentAction}>
                  <input type="hidden" name="organization_id" value={org.id} />
                  <input type="hidden" name="document_id" value={d.id} />
                  <button type="submit" title="Archivar" aria-label={`Archivar ${d.title}`} className="text-[hsl(var(--muted))] hover:text-red-400">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
