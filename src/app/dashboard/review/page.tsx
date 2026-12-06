import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { LEVEL_LABEL, summarizeCatalog } from '@/lib/knowledge/quality'
import { LEVEL_STYLE, SuggestionRow } from '@/components/dashboard/catalog-quality'

// "Mejorar con IA" se ejecuta desde la página de cada cliente; aquí solo se aprueba y se revisa.
export const maxDuration = 60

const INBOX = 40

export default async function ReviewPage() {
  const supabase = await createClient()
  const [orgsRes, itemsRes] = await Promise.all([
    supabase.from('organizations').select('id, name, business_type').order('name'),
    supabase.from('catalog_items')
      .select('id, organization_id, name, description, category, price, suggested_description, review_status, enriched_at')
      .eq('status', 'active').limit(5000),
  ])

  const missing = !!itemsRes.error
  const orgs = orgsRes.data ?? []
  const items = itemsRes.data ?? []
  const orgName = new Map(orgs.map((o) => [o.id, o.name]))

  const rows = orgs
    .map((o) => {
      const mine = items.filter((i) => i.organization_id === o.id).map((i) => ({ ...i, price: i.price === null ? null : Number(i.price) }))
      const summary = summarizeCatalog(mine)
      return {
        org: o,
        summary,
        pending: mine.filter((i) => i.review_status === 'pending' && i.suggested_description).length,
        toReview: mine.filter((i) => !i.enriched_at).length,
      }
    })
    .filter((r) => r.summary.total > 0)
    // Los más flojos primero: ahí es donde más se gana
    .sort((a, b) => a.summary.score - b.summary.score)

  const inbox = items.filter((i) => i.review_status === 'pending' && i.suggested_description)
  const card = 'bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl p-6'

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Calidad de datos</h1>
        <p className="text-sm text-[hsl(var(--muted))] mt-1">
          Todos los negocios en un solo lugar: los catálogos más flojos arriba y las descripciones que la IA sugirió y esperan tu aprobación.
        </p>
      </div>

      {missing && (
        <div className="p-3 rounded-lg bg-yellow-500/10 border border-yellow-500/20 text-xs text-yellow-300">
          Aplica la migración <code>013_catalog_enrichment.sql</code> en Supabase (SQL Editor) y recarga esta página.
        </div>
      )}

      <section className={card}>
        <h2 className="font-semibold mb-3">Negocios ({rows.length})</h2>
        {rows.length === 0 ? (
          <p className="text-sm text-[hsl(var(--muted))]">Todavía no hay catálogos cargados. Sube uno desde Clientes → (negocio) → Catálogo y documentos.</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-[hsl(var(--border))]">
            <table className="w-full text-sm">
              <thead className="bg-[hsl(var(--surface-raised))] text-left text-xs">
                <tr>
                  <th className="p-2">Negocio</th><th className="p-2">Productos</th><th className="p-2">Calidad</th>
                  <th className="p-2">Por completar</th><th className="p-2">Por aprobar</th><th className="p-2" />
                </tr>
              </thead>
              <tbody>
                {rows.map(({ org, summary, pending, toReview }) => (
                  <tr key={org.id} className="border-t border-[hsl(var(--border))]">
                    <td className="p-2 font-medium">{org.name}{org.business_type && <span className="block text-xs font-normal text-[hsl(var(--muted))]">{org.business_type}</span>}</td>
                    <td className="p-2">{summary.total}</td>
                    <td className="p-2">
                      <span className={`px-2 py-0.5 rounded-full border text-xs ${LEVEL_STYLE[summary.level]}`}>{LEVEL_LABEL[summary.level]} · {summary.score}</span>
                    </td>
                    <td className="p-2">{summary.weak > 0 ? summary.weak : '—'}</td>
                    <td className="p-2">{pending > 0 ? pending : '—'}{toReview > 0 && <span className="block text-[11px] text-[hsl(var(--muted))]">{toReview} sin revisar por IA</span>}</td>
                    <td className="p-2 text-right">
                      <Link href={`/dashboard/clients/${org.id}/knowledge#calidad`} className="text-xs text-[hsl(var(--brand))] hover:underline">Abrir →</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className={card}>
        <h2 className="font-semibold mb-1">Descripciones por aprobar ({inbox.length})</h2>
        <p className="text-sm text-[hsl(var(--muted))] mb-4">
          Aprobar la publica para que el asistente la use. Rechazar la descarta. Los sinónimos no necesitan aprobación.
        </p>
        {inbox.length === 0 ? (
          <p className="text-sm text-[hsl(var(--muted))]">No hay nada pendiente.</p>
        ) : (
          <>
            <ul className="space-y-2">
              {inbox.slice(0, INBOX).map((i) => (
                <SuggestionRow
                  key={i.id}
                  organizationId={i.organization_id}
                  id={i.id}
                  name={i.name}
                  suggestion={i.suggested_description!}
                  orgName={orgName.get(i.organization_id)}
                />
              ))}
            </ul>
            {inbox.length > INBOX && <p className="text-xs text-[hsl(var(--muted))] mt-2">Mostrando {INBOX} de {inbox.length}; al aprobar salen más.</p>}
          </>
        )}
      </section>
    </div>
  )
}
