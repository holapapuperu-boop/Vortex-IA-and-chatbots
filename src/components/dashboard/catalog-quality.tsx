import { Check, X } from 'lucide-react'
import {
  LEVEL_LABEL,
  WEAK_ITEM_SCORE,
  findDuplicateNames,
  scoreItem,
  summarizeCatalog,
  type QualityLevel,
} from '@/lib/knowledge/quality'
import {
  approveAllSuggestionsAction,
  reviewSuggestionAction,
  updateCatalogItemAction,
} from '@/lib/dashboard/enrich-actions'
import { EnrichButton } from './enrich-button'

export interface QualityRow {
  id: string
  name: string
  description: string | null
  category: string | null
  price: number | null
  suggested_description: string | null
  review_status: string
  enriched_at: string | null
}

export const LEVEL_STYLE: Record<QualityLevel, string> = {
  good: 'bg-green-500/10 text-green-400 border-green-500/20',
  fair: 'bg-yellow-500/10 text-yellow-300 border-yellow-500/20',
  weak: 'bg-red-500/10 text-red-400 border-red-500/20',
}

const SHOWN_WEAK = 12
const inputClass =
  'w-full px-2.5 py-1.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--surface-raised))] text-sm focus:outline-none focus:ring-2 focus:ring-[hsl(var(--brand))]/40'

export function CatalogQuality({ organizationId, rows }: { organizationId: string; rows: QualityRow[] }) {
  if (rows.length === 0) return null
  const summary = summarizeCatalog(rows)
  const dups = findDuplicateNames(rows.map((r) => r.name))
  const pending = rows.filter((r) => r.review_status === 'pending' && r.suggested_description)
  const toReview = rows.filter((r) => !r.enriched_at).length
  const weak = rows
    .map((r) => ({ row: r, q: scoreItem(r, dups) }))
    .filter((x) => x.q.score < WEAK_ITEM_SCORE)
    .sort((a, b) => a.q.score - b.q.score)

  return (
    <section id="calidad" className="bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">Calidad del catálogo</h2>
          <p className="text-sm text-[hsl(var(--muted))] mt-1">
            El asistente solo puede responder bien con lo que está escrito aquí. Mientras más claro cada producto, mejores respuestas.
          </p>
        </div>
        <div className={`px-3 py-1.5 rounded-lg border text-sm font-medium ${LEVEL_STYLE[summary.level]}`}>
          {LEVEL_LABEL[summary.level]} · {summary.score}/100
        </div>
      </div>

      <p className="text-sm">
        <b>{summary.withIssues}</b> de {summary.total} producto{summary.total !== 1 ? 's' : ''} con datos incompletos
        {summary.weak > 0 ? <>, <b>{summary.weak}</b> necesitan que los completes tú</> : ''}.
      </p>

      <div>
        <h3 className="text-sm font-medium mb-1">1. Dejar que la IA ayude</h3>
        <p className="text-xs text-[hsl(var(--muted))] mb-3">
          Agrega sinónimos y modismos (se aplican solos: solo sirven para buscar) y sugiere descripciones donde faltan
          (esas las apruebas tú abajo). Nunca inventa precios ni características.
        </p>
        <EnrichButton organizationId={organizationId} pendingCount={toReview} />
      </div>

      {pending.length > 0 && (
        <div>
          <div className="flex items-center justify-between gap-3 mb-2">
            <h3 className="text-sm font-medium">2. Descripciones por aprobar ({pending.length})</h3>
            <form action={approveAllSuggestionsAction}>
              <input type="hidden" name="organization_id" value={organizationId} />
              <button className="px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs hover:bg-[hsl(var(--surface-raised))]">
                Aprobar todas
              </button>
            </form>
          </div>
          <ul className="space-y-2">
            {pending.slice(0, 30).map((r) => (
              <SuggestionRow key={r.id} organizationId={organizationId} id={r.id} name={r.name} suggestion={r.suggested_description!} />
            ))}
          </ul>
          {pending.length > 30 && <p className="text-xs text-[hsl(var(--muted))] mt-2">Mostrando 30 de {pending.length}; al aprobar salen más.</p>}
        </div>
      )}

      {weak.length > 0 && (
        <div>
          <h3 className="text-sm font-medium mb-1">{pending.length > 0 ? '3' : '2'}. Productos que debes completar ({weak.length})</h3>
          <p className="text-xs text-[hsl(var(--muted))] mb-3">
            Faltan datos que solo el negocio sabe (qué es, qué incluye). Ábrelos, escribe una descripción y guarda.
          </p>
          <ul className="space-y-2">
            {weak.slice(0, SHOWN_WEAK).map(({ row, q }) => (
              <li key={row.id} className="border border-[hsl(var(--border))] rounded-lg">
                <details>
                  <summary className="flex flex-wrap items-center gap-2 p-3 cursor-pointer text-sm">
                    <span className="font-medium">{row.name}</span>
                    {q.issues.map((i) => (
                      <span key={i.code} className="px-2 py-0.5 rounded-full bg-yellow-500/10 text-yellow-300 text-[11px]">{i.label}</span>
                    ))}
                  </summary>
                  <form action={updateCatalogItemAction} className="p-3 pt-0 space-y-2">
                    <input type="hidden" name="organization_id" value={organizationId} />
                    <input type="hidden" name="id" value={row.id} />
                    <label className="block text-xs">Nombre claro
                      <input name="name" defaultValue={row.name} required maxLength={200} className={`${inputClass} mt-1`} />
                    </label>
                    <label className="block text-xs">Descripción (qué es, qué incluye, para quién)
                      <textarea name="description" defaultValue={row.description ?? ''} rows={3} maxLength={4000} className={`${inputClass} mt-1`} />
                    </label>
                    <label className="block text-xs">Categoría
                      <input name="category" defaultValue={row.category ?? ''} maxLength={100} className={`${inputClass} mt-1`} />
                    </label>
                    <button className="px-3 py-1.5 rounded-lg bg-[hsl(var(--brand))] text-white text-xs font-medium hover:opacity-90">Guardar</button>
                  </form>
                </details>
              </li>
            ))}
          </ul>
          {weak.length > SHOWN_WEAK && (
            <p className="text-xs text-[hsl(var(--muted))] mt-2">Mostrando los {SHOWN_WEAK} más flojos de {weak.length}; al completarlos aparecen los siguientes.</p>
          )}
        </div>
      )}
    </section>
  )
}

export function SuggestionRow({ organizationId, id, name, suggestion, orgName }: {
  organizationId: string; id: string; name: string; suggestion: string; orgName?: string
}) {
  return (
    <li className="border border-[hsl(var(--border))] rounded-lg p-3 text-sm">
      <p className="font-medium">
        {name}
        {orgName && <span className="ml-2 text-xs font-normal text-[hsl(var(--muted))]">{orgName}</span>}
      </p>
      <p className="text-[hsl(var(--muted))] mt-1 break-words">“{suggestion}”</p>
      <form action={reviewSuggestionAction} className="flex gap-2 mt-2">
        <input type="hidden" name="organization_id" value={organizationId} />
        <input type="hidden" name="id" value={id} />
        <button name="decision" value="approve" className="px-3 py-1 rounded-lg bg-green-500/10 text-green-400 border border-green-500/20 text-xs flex items-center gap-1 hover:bg-green-500/20">
          <Check className="w-3.5 h-3.5" /> Aprobar
        </button>
        <button name="decision" value="reject" className="px-3 py-1 rounded-lg border border-[hsl(var(--border))] text-xs text-[hsl(var(--muted))] flex items-center gap-1 hover:text-red-400">
          <X className="w-3.5 h-3.5" /> Rechazar
        </button>
      </form>
    </li>
  )
}
