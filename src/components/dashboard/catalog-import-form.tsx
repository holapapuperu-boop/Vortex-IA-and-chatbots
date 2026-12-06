'use client'

import { useActionState, useState, useTransition, type FormEvent } from 'react'
import { AlertTriangle, CheckCircle, Loader2, Upload } from 'lucide-react'
import { importCatalogAction, type CatalogImported, type CatalogPreview } from '@/lib/dashboard/knowledge-actions'
import { formatPrice } from '@/lib/ai/prompt'
import type { ActionResult } from '@/lib/auth/actions'
import { LEVEL_LABEL } from '@/lib/knowledge/quality'

interface Props {
  organizationId: string
  assistants: { id: string; name: string }[]
}

const initial: ActionResult<CatalogPreview | CatalogImported> = { success: false, error: '' }
const inputClass =
  'w-full px-3 py-2 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--surface-raised))] text-sm focus:outline-none focus:ring-2 focus:ring-[hsl(var(--brand))]/40'

export function CatalogImportForm({ organizationId, assistants }: Props) {
  const [state, formAction] = useActionState(importCatalogAction, initial)
  const [pending, startTransition] = useTransition()
  const [fileName, setFileName] = useState('')

  // Se envía a mano (no con action=) para que React NO vacíe el campo del archivo entre "Revisar" e "Importar".
  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null
    const fd = new FormData(e.currentTarget, submitter)
    startTransition(() => formAction(fd))
  }

  const data = state.success ? state.data : undefined

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <input type="hidden" name="organization_id" value={organizationId} />

      <div>
        <label className="block text-sm font-medium mb-1.5">Archivo Excel (.xlsx) o CSV</label>
        <input
          type="file"
          name="file"
          accept=".xlsx,.csv"
          required
          onChange={(e) => setFileName(e.target.files?.[0]?.name ?? '')}
          className={inputClass}
        />
        <p className="text-xs text-[hsl(var(--muted))] mt-1.5">
          La primera fila son los encabezados. Reconoce: <b>Nombre</b> (obligatorio), Código, Descripción, Categoría,
          Precio, Disponible y Foto (enlace https). Máx. 4 MB y 2000 filas.{' '}
          <a href={`/dashboard/clients/${organizationId}/knowledge/template`} className="text-[hsl(var(--brand))] hover:underline font-medium">
            Descargar plantilla de Excel
          </a>{' '}
          (con guía y ejemplos para el rubro del negocio).
        </p>
      </div>

      {assistants.length > 1 && (
        <div>
          <label className="block text-sm font-medium mb-1.5">¿Para qué asistente?</label>
          <select name="assistant_id" className={inputClass} defaultValue="">
            <option value="">Todos los asistentes del negocio</option>
            {assistants.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
        </div>
      )}

      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="replace" className="mt-0.5" />
        <span>
          Reemplazar el catálogo actual
          <span className="block text-xs text-[hsl(var(--muted))]">
            Lo que no venga en este archivo se archiva. Si no lo marcas, solo se crean y actualizan productos (por código).
          </span>
        </span>
      </label>

      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="enrich" defaultChecked className="mt-0.5" />
        <span>
          Mejorar con IA al importar
          <span className="block text-xs text-[hsl(var(--muted))]">
            Agrega sinónimos y modismos para que el asistente entienda cómo piden las cosas, y sugiere descripciones para los productos
            que no tienen (esas las apruebas tú antes de que el asistente las use).
          </span>
        </span>
      </label>

      <div className="flex gap-2">
        <button
          type="submit" name="intent" value="preview" disabled={pending || !fileName}
          className="px-4 py-2 rounded-lg border border-[hsl(var(--border))] text-sm font-medium hover:bg-[hsl(var(--surface-raised))] disabled:opacity-50"
        >
          Revisar antes de importar
        </button>
        <button
          type="submit" name="intent" value="import" disabled={pending || !fileName}
          className="px-4 py-2 rounded-lg bg-[hsl(var(--brand))] text-white text-sm font-medium hover:opacity-90 disabled:opacity-50 flex items-center gap-2"
        >
          {pending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
          Importar
        </button>
      </div>

      {!state.success && state.error && (
        <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-sm">{state.error}</div>
      )}

      {data?.mode === 'import' && (
        <div className="flex items-start gap-2 p-3 rounded-lg bg-green-500/10 border border-green-500/20 text-green-400 text-sm">
          <CheckCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
          <p>
            Listo: {data.inserted} nuevos, {data.updated} actualizados
            {data.archived > 0 ? `, ${data.archived} archivados` : ''}.
            {data.warningCount > 0 ? ` (${data.warningCount} avisos.)` : ''}
            {data.enrichment && !data.enrichment.error && (
              <span className="block mt-1">
                IA: {data.enrichment.processed} productos mejorados
                {data.enrichment.suggestions > 0 ? `, ${data.enrichment.suggestions} descripciones esperan tu aprobación (sección “Calidad del catálogo”)` : ''}
                {data.enrichment.remaining > 0 ? `. Faltan ${data.enrichment.remaining}: pulsa “Mejorar con IA” para seguir` : ''}.
              </span>
            )}
          </p>
        </div>
      )}

      {data?.mode === 'import' && data.enrichment?.error && (
        <div className="flex items-start gap-2 p-3 rounded-lg bg-yellow-500/10 border border-yellow-500/20 text-yellow-300 text-sm">
          <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
          <p>El catálogo se importó, pero la mejora con IA no terminó: {data.enrichment.error}</p>
        </div>
      )}

      {data?.mode === 'preview' && (
        <div className="space-y-3 text-sm">
          <p className="font-medium">
            Encontré {data.total} producto{data.total !== 1 ? 's' : ''} válido{data.total !== 1 ? 's' : ''}
            {data.errorCount > 0 ? ` y ${data.errorCount} fila${data.errorCount !== 1 ? 's' : ''} con error (se omiten)` : ''}.
          </p>
          {data.quality.withIssues > 0 && (
            <div className="p-3 rounded-lg bg-yellow-500/10 border border-yellow-500/20 text-yellow-300 text-xs">
              Calidad del archivo: <b>{LEVEL_LABEL[data.quality.level]} ({data.quality.score}/100)</b>. {data.quality.withIssues} de {data.quality.total} productos
              tienen datos incompletos (sin descripción, categoría o precio, o con nombre poco claro).
              {' '}Puedes completarlos en el Excel antes de importar, o importar y dejar que la IA ayude (los de nombre genérico los completas tú después).
            </div>
          )}
          <div className="overflow-x-auto rounded-lg border border-[hsl(var(--border))]">
            <table className="w-full text-xs">
              <thead className="bg-[hsl(var(--surface-raised))] text-left">
                <tr><th className="p-2">Producto</th><th className="p-2">Código</th><th className="p-2">Categoría</th><th className="p-2">Precio</th><th className="p-2">Estado</th></tr>
              </thead>
              <tbody>
                {data.sample.map((it, i) => (
                  <tr key={i} className="border-t border-[hsl(var(--border))]">
                    <td className="p-2">{it.name}</td>
                    <td className="p-2">{it.sku ?? '—'}</td>
                    <td className="p-2">{it.category ?? '—'}</td>
                    <td className="p-2">{formatPrice(it.price, 'USD')}</td>
                    <td className="p-2">{it.available ? 'Disponible' : 'Agotado'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data.total > data.sample.length && (
            <p className="text-xs text-[hsl(var(--muted))]">Mostrando {data.sample.length} de {data.total}.</p>
          )}
          {[...data.errors.map((e) => ({ ...e, kind: 'error' as const })), ...data.warnings.map((w) => ({ ...w, kind: 'warn' as const }))].length > 0 && (
            <ul className="space-y-1 text-xs">
              {data.errors.map((e, i) => (
                <li key={`e${i}`} className="flex gap-1.5 text-red-400"><AlertTriangle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />Fila {e.row}: {e.message}</li>
              ))}
              {data.warnings.map((w, i) => (
                <li key={`w${i}`} className="flex gap-1.5 text-yellow-300"><AlertTriangle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />Fila {w.row}: {w.message}</li>
              ))}
            </ul>
          )}
          <p className="text-xs text-[hsl(var(--muted))]">Si se ve bien, pulsa <b>Importar</b>.</p>
        </div>
      )}
    </form>
  )
}
