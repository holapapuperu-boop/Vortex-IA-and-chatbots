'use client'

import { useActionState, useMemo, useState } from 'react'
import { AlertTriangle, Check, ChevronLeft, ChevronRight, Download, Loader2, Lock, Plus, RotateCcw, Search, Sparkles, Trash2 } from 'lucide-react'
import { toolDenial } from '@/lib/assistant-config/entitlements'
import { TOOL_CATALOG, TOOL_IDS, type TierId } from '@/lib/assistant-config/tools'
import { composeInstructions, effectiveRuleText, type CustomRule, type RuleChoice } from '@/lib/builder/compose'
import { getTemplate, searchTemplates, TEMPLATE_LIBRARY } from '@/lib/builder/library'
import { GROUP_LABEL, MAX_CUSTOM_RULE_CHARS, MAX_CUSTOM_RULES, MAX_INSTRUCTIONS_CHARS, MAX_NOTES_CHARS, MAX_RULE_CHARS, RULE_GROUPS, type RuleGroup } from '@/lib/builder/types'
import { MAX_QUICK_REPLIES, MAX_QUICK_REPLY_CHARS, MAX_WELCOME_CHARS } from '@/lib/chat/config'
import { createFromTemplateAction } from '@/lib/dashboard/builder-actions'
import type { ActionResult } from '@/lib/auth/actions'

const initial: ActionResult = { success: false, error: '' }
const STEPS = ['Plantilla', 'Básicos', 'Reglas', 'Herramientas', 'Revisar'] as const
const input = 'w-full mt-1 px-3 py-2 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--surface-raised))] text-sm'
const card = 'bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl'

const DENIAL_TEXT = {
  plan: 'No incluida en el plan de este negocio',
  sensitive_business: 'Bloqueada en negocios sensibles',
  volatile_pricing: 'Bloqueada con precios que cambian',
  platform_policy: 'Desactivada por ahora (WhatsApp no oficial)',
} as const

interface Props {
  organizationId: string
  organizationName: string
  suggestedTemplateId: string | null
  tier: TierId
  tierLabel: string
  existingAssistants: number
  maxAssistants: number
  /** Si viene, se edita un asistente existente (plantilla fija) */
  editing?: {
    assistantId: string
    status: string
    assistantName: string
    welcome: string
    quick: string[]
    config: { templateId: string; tone: string; rules: Record<string, RuleChoice>; custom: CustomRule[]; notes: string; tools: string[]; restrictions: { sensitiveBusiness: boolean; volatilePricing: boolean } }
  } | null
}

export function BuilderWizard({ organizationId, organizationName, suggestedTemplateId, tier, tierLabel, existingAssistants, maxAssistants, editing = null }: Props) {
  const [state, action, pending] = useActionState(createFromTemplateAction, initial)
  const [step, setStep] = useState(editing ? 1 : 0)
  const [query, setQuery] = useState('')
  const [templateId, setTemplateId] = useState<string | null>(editing?.config.templateId ?? suggestedTemplateId)
  const template = templateId ? getTemplate(templateId) : null

  const [assistantName, setAssistantName] = useState(editing?.assistantName ?? '')
  const [tone, setTone] = useState(editing?.config.tone ?? '')
  const [welcome, setWelcome] = useState(editing?.welcome ?? '')
  const [quick, setQuick] = useState<string[]>(editing?.quick ?? [])
  const [rules, setRules] = useState<Record<string, RuleChoice>>(editing?.config.rules ?? {})
  const [custom, setCustom] = useState<CustomRule[]>(editing?.config.custom ?? [])
  const [notes, setNotes] = useState(editing?.config.notes ?? '')
  const [tools, setTools] = useState<string[]>(editing?.config.tools ?? [])
  const [sensitive, setSensitive] = useState(editing?.config.restrictions.sensitiveBusiness ?? false)
  const [volatile, setVolatile] = useState(editing?.config.restrictions.volatilePricing ?? false)
  const [override, setOverride] = useState(false)

  const overLimit = !editing && existingAssistants >= maxAssistants

  function pick(id: string) {
    if (editing) return // al editar, la plantilla no se cambia
    const t = getTemplate(id)
    if (!t) return
    setTemplateId(id)
    setAssistantName(t.assistantName)
    setTone(t.tone)
    setWelcome(t.welcome)
    setQuick([...t.quickReplies])
    setRules({})
    setCustom([])
    setNotes('')
    setTools([...t.tools])
    setSensitive(t.restrictions.sensitiveBusiness)
    setVolatile(t.restrictions.volatilePricing)
  }

  const restrictions = { sensitiveBusiness: sensitive, volatilePricing: volatile }
  const composed = useMemo(
    () => (template ? composeInstructions(template, { businessName: organizationName, tone, rules, custom, notes }) : null),
    [template, organizationName, tone, rules, custom, notes]
  )
  const results = searchTemplates(query)
  const activeTools = tools.filter((t) => toolDenial(t as never, tier, restrictions) === null && TOOL_CATALOG[t as keyof typeof TOOL_CATALOG].implemented)

  const payload = template
    ? JSON.stringify({ organizationId, templateId: template.id, assistantName, tone, welcome, quickReplies: quick.filter(Boolean), rules, custom, notes, tools: activeTools, restrictions, overrideLimit: override, ...(editing ? { assistantId: editing.assistantId } : {}) })
    : ''

  const canNext = [!!template, assistantName.trim().length >= 2, !!composed && !composed.tooLong, true][step] ?? true

  return (
    <div className="space-y-5">
      <ol className="flex flex-wrap gap-2 text-xs">
        {STEPS.map((s, i) => (
          <li key={s} className={`px-3 py-1 rounded-full border ${i === step ? 'border-[hsl(var(--brand))] text-[hsl(var(--brand))]' : i < step ? 'border-green-500/30 text-green-400' : 'border-[hsl(var(--border))] text-[hsl(var(--muted))]'}`}>
            {i < step ? '✓ ' : `${i + 1}. `}{s}
          </li>
        ))}
      </ol>

      {/* 1. Plantilla */}
      {step === 0 && (
        <div className="space-y-3">
          <p className="text-sm text-[hsl(var(--muted))]">Elige el tipo de negocio. Trae reglas ya pensadas que podrás activar, desactivar y editar en el siguiente paso.</p>
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-3 text-[hsl(var(--muted))]" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar: veterinaria, pupusería, barbería…" className={`${input} pl-9 mt-0`} />
          </div>
          <div className="grid sm:grid-cols-2 gap-2">
            {results.map((t) => (
              <button type="button" key={t.id} disabled={!!editing && t.id !== templateId} onClick={() => pick(t.id)} className={`disabled:opacity-40 text-left p-3 rounded-xl border transition-colors ${templateId === t.id ? 'border-[hsl(var(--brand))] bg-[hsl(var(--brand))]/10' : 'border-[hsl(var(--border))] hover:border-[hsl(var(--brand))]/50'}`}>
                <span className="flex items-center justify-between gap-2">
                  <span className="font-medium text-sm">{t.label}</span>
                  {t.id === suggestedTemplateId && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-[hsl(var(--brand))]/15 text-[hsl(var(--brand))] flex items-center gap-1"><Sparkles className="w-3 h-3" /> Sugerida</span>}
                  {templateId === t.id && <Check className="w-4 h-4 text-[hsl(var(--brand))]" />}
                </span>
                <span className="block text-xs text-[hsl(var(--muted))] mt-1">{t.summary}</span>
                <span className="block text-[10px] text-[hsl(var(--muted))] mt-1">{t.rules.length} reglas · {t.tools.length} herramientas</span>
              </button>
            ))}
            {results.length === 0 && <p className="text-sm text-[hsl(var(--muted))] col-span-2">Sin resultados. Usa «Otro negocio (base en blanco)».</p>}
          </div>
        </div>
      )}

      {/* 2. Básicos */}
      {step === 1 && template && (
        <div className={`${card} p-4 space-y-3`}>
          <label className="block text-xs font-medium">Nombre del asistente
            <input value={assistantName} onChange={(e) => setAssistantName(e.target.value)} maxLength={60} className={input} />
          </label>
          <label className="block text-xs font-medium">Tono
            <input value={tone} onChange={(e) => setTone(e.target.value)} maxLength={200} className={input} />
          </label>
          <label className="block text-xs font-medium">Saludo inicial <span className="font-normal text-[hsl(var(--muted))]">({'{asistente}'} y {'{negocio}'} se reemplazan solos)</span>
            <textarea value={welcome} onChange={(e) => setWelcome(e.target.value)} maxLength={MAX_WELCOME_CHARS} rows={2} className={input} />
          </label>
          <div>
            <p className="text-xs font-medium">Atajos del chat <span className="font-normal text-[hsl(var(--muted))]">(botones de pregunta rápida, máx. {MAX_QUICK_REPLIES})</span></p>
            {quick.map((q, i) => (
              <div key={i} className="flex gap-2 mt-1">
                <input value={q} maxLength={MAX_QUICK_REPLY_CHARS} onChange={(e) => setQuick(quick.map((x, j) => (j === i ? e.target.value : x)))} className={`${input} mt-0`} />
                <button type="button" aria-label="Quitar atajo" onClick={() => setQuick(quick.filter((_, j) => j !== i))} className="px-2 text-[hsl(var(--muted))] hover:text-red-400"><Trash2 className="w-4 h-4" /></button>
              </div>
            ))}
            {quick.length < MAX_QUICK_REPLIES && <button type="button" onClick={() => setQuick([...quick, ''])} className="mt-2 text-xs text-[hsl(var(--brand))] flex items-center gap-1"><Plus className="w-3 h-3" /> Agregar atajo</button>}
          </div>
          <div className="flex flex-wrap gap-4 text-xs border-t border-[hsl(var(--border))] pt-3">
            <label className="flex items-center gap-2"><input type="checkbox" checked={sensitive} onChange={(e) => setSensitive(e.target.checked)} /> Negocio sensible (salud, legal…): sin cotización automática</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={volatile} onChange={(e) => setVolatile(e.target.checked)} /> Los precios cambian seguido: sin cotización automática</label>
          </div>
        </div>
      )}

      {/* 3. Reglas */}
      {step === 2 && template && composed && (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs">
            <p className="text-[hsl(var(--muted))]">Activa las reglas que apliquen y edita el texto si hace falta. {'{negocio}'} se reemplaza por «{organizationName}».</p>
            <span className={composed.tooLong ? 'text-red-400 font-medium' : 'text-[hsl(var(--muted))]'}>{composed.length}/{MAX_INSTRUCTIONS_CHARS}</span>
          </div>
          {RULE_GROUPS.map((g) => {
            const list = template.rules.filter((r) => r.group === g)
            const extra = custom.map((c, i) => ({ c, i })).filter((x) => x.c.group === g)
            if (list.length === 0 && extra.length === 0) return null
            return (
              <section key={g} className={`${card} p-3 space-y-2`}>
                <h3 className="text-xs font-semibold">{GROUP_LABEL[g]}</h3>
                {list.map((r) => {
                  const choice = rules[r.id]
                  const on = choice ? choice.enabled : r.defaultOn
                  const text = choice?.text ?? r.text
                  const edited = choice?.text !== undefined && choice.text !== r.text
                  return (
                    <div key={r.id} className={`rounded-lg border p-2 ${on ? 'border-[hsl(var(--border))]' : 'border-transparent opacity-60'}`}>
                      <label className="flex items-center gap-2 text-sm font-medium">
                        <input type="checkbox" checked={on} onChange={(e) => setRules({ ...rules, [r.id]: { ...choice, enabled: e.target.checked } })} />
                        {r.title}
                        {edited && <span className="text-[10px] px-1.5 rounded-full bg-yellow-500/10 text-yellow-400">editada</span>}
                      </label>
                      {on && (
                        <div className="mt-1.5">
                          <textarea value={text} maxLength={MAX_RULE_CHARS} rows={2} onChange={(e) => setRules({ ...rules, [r.id]: { enabled: true, text: e.target.value } })} className={`${input} mt-0 text-xs`} />
                          {edited && <button type="button" onClick={() => setRules({ ...rules, [r.id]: { enabled: true } })} className="text-[10px] text-[hsl(var(--muted))] hover:underline flex items-center gap-1 mt-0.5"><RotateCcw className="w-3 h-3" /> Restaurar texto original</button>}
                          {!edited && text.includes('{negocio}') && <p className="text-[10px] text-[hsl(var(--muted))] mt-0.5">Vista: {effectiveRuleText(r, choice, organizationName)}</p>}
                        </div>
                      )}
                    </div>
                  )
                })}
                {extra.map(({ c, i }) => (
                  <div key={`c${i}`} className="flex gap-2 items-start rounded-lg border border-[hsl(var(--border))] p-2">
                    <textarea value={c.text} maxLength={MAX_CUSTOM_RULE_CHARS} rows={2} onChange={(e) => setCustom(custom.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} className={`${input} mt-0 text-xs`} />
                    <button type="button" aria-label="Quitar regla" onClick={() => setCustom(custom.filter((_, j) => j !== i))} className="px-1 text-[hsl(var(--muted))] hover:text-red-400"><Trash2 className="w-4 h-4" /></button>
                  </div>
                ))}
              </section>
            )
          })}
          <div className={`${card} p-3 space-y-2`}>
            <h3 className="text-xs font-semibold">Reglas propias de este negocio <span className="font-normal text-[hsl(var(--muted))]">({custom.length}/{MAX_CUSTOM_RULES})</span></h3>
            {custom.length < MAX_CUSTOM_RULES && (
              <div className="flex flex-wrap gap-1.5">
                {RULE_GROUPS.map((g: RuleGroup) => <button type="button" key={g} onClick={() => setCustom([...custom, { group: g, text: '' }])} className="text-[11px] px-2 py-1 rounded-full border border-[hsl(var(--border))] hover:border-[hsl(var(--brand))]">+ {GROUP_LABEL[g]}</button>)}
              </div>
            )}
            <label className="block text-xs font-medium">Notas adicionales
              <textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={MAX_NOTES_CHARS} rows={2} placeholder="Algo particular de este negocio (feriados, zonas que no atienden…)" className={input} />
            </label>
          </div>
          {composed.problems.length > 0 && <p className="text-xs text-red-400">{composed.problems[0]}</p>}
        </div>
      )}

      {/* 4. Herramientas */}
      {step === 3 && template && (
        <div className="space-y-2">
          <p className="text-xs text-[hsl(var(--muted))]">Plan del negocio: <b>{tierLabel}</b>. Solo se pueden activar las herramientas que incluye y que ya funcionan.</p>
          {TOOL_IDS.map((id) => {
            const def = TOOL_CATALOG[id]
            const denial = toolDenial(id, tier, restrictions)
            const locked = denial !== null
            const soon = !locked && !def.implemented
            const checked = tools.includes(id) && !locked && !soon
            return (
              <label key={id} className={`${card} p-3 flex items-start gap-3 text-sm ${locked || soon ? 'opacity-60' : ''}`}>
                <input type="checkbox" disabled={locked || soon} checked={checked} onChange={(e) => setTools(e.target.checked ? [...tools, id] : tools.filter((x) => x !== id))} className="mt-1" />
                <span className="flex-1">
                  <span className="font-medium flex items-center gap-2">{def.label}{locked && <Lock className="w-3 h-3" />}</span>
                  <span className="block text-xs text-[hsl(var(--muted))]">{def.description}</span>
                  {locked && <span className="block text-[11px] text-yellow-400 mt-0.5">{DENIAL_TEXT[denial]}</span>}
                  {soon && <span className="block text-[11px] text-[hsl(var(--muted))] mt-0.5">Próximamente</span>}
                </span>
              </label>
            )
          })}
        </div>
      )}

      {/* 5. Revisar */}
      {step === 4 && template && composed && (
        <div className="space-y-4">
          {overLimit && (
            <div className="p-3 rounded-lg bg-yellow-500/10 border border-yellow-500/20 text-xs text-yellow-300 space-y-1.5">
              <p className="flex items-center gap-1.5 font-medium"><AlertTriangle className="w-3.5 h-3.5" /> {organizationName} ya tiene {existingAssistants} de {maxAssistants} asistente(s) de su plan ({tierLabel}).</p>
              <label className="flex items-center gap-2"><input type="checkbox" checked={override} onChange={(e) => setOverride(e.target.checked)} /> Crear igual (excepción autorizada)</label>
            </div>
          )}
          <section className={`${card} p-3`}>
            <h3 className="text-xs font-semibold mb-1">Así quedarán las instrucciones ({composed.length} caracteres)</h3>
            <pre className="whitespace-pre-wrap text-xs text-[hsl(var(--muted))] max-h-72 overflow-y-auto">{composed.text}</pre>
          </section>
          <section className={`${card} p-3 space-y-1`}>
            <h3 className="text-xs font-semibold">Para que responda bien, el negocio debe aportar</h3>
            {template.dataChecklist.map((c) => (
              <p key={c.item} className="text-xs"><b>{c.item}.</b> <span className="text-[hsl(var(--muted))]">{c.why}</span></p>
            ))}
            <a href={`/dashboard/clients/${organizationId}/knowledge/template?kind=${template.catalogKindId}`} className="inline-flex items-center gap-1 text-xs text-[hsl(var(--brand))] hover:underline mt-1"><Download className="w-3 h-3" /> Descargar plantilla de Excel del catálogo</a>
          </section>
          {editing
            ? <p className="text-xs text-[hsl(var(--muted))]">Se guardan los cambios en el asistente existente. Su estado no cambia (ahora: <b>{editing.status}</b>){editing.status === 'active' ? ': los cambios se verán de inmediato en el chat, así que pruébalo después' : ''}.</p>
            : <p className="text-xs text-[hsl(var(--muted))]">Se crea como <b>borrador</b>: cárgale el conocimiento, pruébalo y actívalo cuando esté listo.</p>}
          <form action={action}>
            <input type="hidden" name="payload" value={payload} />
            <button disabled={pending || (overLimit && !override) || composed.tooLong} className="px-4 py-2 rounded-lg bg-[hsl(var(--brand))] text-white text-sm font-medium hover:opacity-90 disabled:opacity-50 flex items-center gap-2">
              {pending && <Loader2 className="w-4 h-4 animate-spin" />} {editing ? 'Guardar cambios' : 'Crear asistente (borrador)'}
            </button>
            {!pending && !state.success && state.error && <p className="text-sm text-red-400 mt-2">{state.error}</p>}
          </form>
        </div>
      )}

      <div className="flex justify-between pt-2">
        <button type="button" disabled={step === 0} onClick={() => setStep(step - 1)} className="px-3 py-2 rounded-lg border border-[hsl(var(--border))] text-sm disabled:opacity-40 flex items-center gap-1"><ChevronLeft className="w-4 h-4" /> Atrás</button>
        {step < STEPS.length - 1 && <button type="button" disabled={!canNext} onClick={() => setStep(step + 1)} className="px-3 py-2 rounded-lg bg-[hsl(var(--brand))] text-white text-sm disabled:opacity-40 flex items-center gap-1">Siguiente <ChevronRight className="w-4 h-4" /></button>}
      </div>
      <p className="text-[10px] text-[hsl(var(--muted))]">{TEMPLATE_LIBRARY.length} plantillas disponibles. Las reglas son una base: el precio, horario y políticas reales salen siempre de la base de conocimiento del negocio.</p>
    </div>
  )
}
