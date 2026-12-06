// Arma las instrucciones del asistente a partir de una plantilla + lo que el administrador activó/editó. Puro.
// El SERVIDOR siempre vuelve a componer desde el id de plantilla y los id de regla: lo que mande el navegador solo puede
// activar/desactivar reglas conocidas y cambiar su texto (con topes), nunca inyectar estructura propia.
import {
  GROUP_LABEL,
  MAX_CUSTOM_RULE_CHARS,
  MAX_CUSTOM_RULES,
  MAX_INSTRUCTIONS_CHARS,
  MAX_NOTES_CHARS,
  MAX_RULE_CHARS,
  RULE_GROUPS,
  type BusinessTemplate,
  type RuleDef,
  type RuleGroup,
} from './types'

export interface RuleChoice {
  enabled: boolean
  /** Texto editado; si falta o está vacío se usa el de la plantilla */
  text?: string
}

export interface CustomRule {
  group: RuleGroup
  text: string
}

export interface BuilderInput {
  businessName: string
  tone?: string
  /** Por id de regla de la plantilla. Lo que no aparezca usa `defaultOn` */
  rules?: Record<string, RuleChoice>
  custom?: CustomRule[]
  notes?: string
}

export interface ComposeResult {
  text: string
  length: number
  tooLong: boolean
  /** Reglas que quedaron activas, en orden (útil para mostrar el resumen) */
  active: { id: string; group: RuleGroup; text: string; edited: boolean }[]
  problems: string[]
}

const clean = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/[ \t]+/g, ' ').trim()
const oneLine = (s: string) => clean(s).replace(/\s*\n+\s*/g, ' ')

export function effectiveRuleText(rule: RuleDef, choice: RuleChoice | undefined, businessName: string): string {
  const raw = choice?.text !== undefined && oneLine(choice.text) ? oneLine(choice.text) : rule.text
  return raw.replaceAll('{negocio}', businessName)
}

export function composeInstructions(template: BusinessTemplate, input: BuilderInput): ComposeResult {
  const problems: string[] = []
  const name = oneLine(input.businessName).slice(0, 80) || 'el negocio'
  const active: ComposeResult['active'] = []

  for (const rule of template.rules) {
    const choice = input.rules?.[rule.id]
    const on = choice ? choice.enabled : rule.defaultOn
    if (!on) continue
    const text = effectiveRuleText(rule, choice, name)
    if (text.length > MAX_RULE_CHARS) {
      problems.push(`La regla "${rule.title}" es muy larga (máx. ${MAX_RULE_CHARS} caracteres).`)
      continue
    }
    active.push({ id: rule.id, group: rule.group, text, edited: text !== rule.text.replaceAll('{negocio}', name) })
  }

  const custom = (input.custom ?? []).slice(0, MAX_CUSTOM_RULES)
  if ((input.custom?.length ?? 0) > MAX_CUSTOM_RULES) problems.push(`Máximo ${MAX_CUSTOM_RULES} reglas propias.`)
  custom.forEach((c, i) => {
    const text = oneLine(c.text)
    if (!text) return
    if (text.length > MAX_CUSTOM_RULE_CHARS) {
      problems.push(`La regla propia ${i + 1} es muy larga (máx. ${MAX_CUSTOM_RULE_CHARS} caracteres).`)
      return
    }
    active.push({ id: `custom_${i + 1}`, group: RULE_GROUPS.includes(c.group) ? c.group : 'politicas', text, edited: true })
  })

  const lines: string[] = []
  const tone = oneLine(input.tone ?? template.tone).slice(0, 200)
  if (tone) lines.push(`Tono: ${tone}.`)
  for (const group of RULE_GROUPS) {
    const items = active.filter((a) => a.group === group)
    if (items.length === 0) continue
    lines.push('', `${GROUP_LABEL[group]}:`, ...items.map((a) => `- ${a.text}`))
  }
  const notes = clean(input.notes ?? '')
  if (notes) {
    if (notes.length > MAX_NOTES_CHARS) problems.push(`Las notas adicionales son muy largas (máx. ${MAX_NOTES_CHARS} caracteres).`)
    else lines.push('', 'Notas adicionales del negocio:', notes)
  }

  const text = lines.join('\n').trim()
  const tooLong = text.length > MAX_INSTRUCTIONS_CHARS
  if (tooLong) problems.push(`Las instrucciones suman ${text.length} caracteres y el máximo es ${MAX_INSTRUCTIONS_CHARS}: desactiva o acorta alguna regla.`)
  return { text, length: text.length, tooLong, active, problems }
}
