// Lee lo que el constructor guardó en `assistants.builder_config` para poder reabrir el asistente. Puro y tolerante:
// lo guardado puede venir de una versión anterior de la plantilla, así que se descartan reglas que ya no existen.
import { z } from 'zod'
import { TOOL_IDS } from '../assistant-config/tools'
import type { CustomRule, RuleChoice } from './compose'
import { getTemplate } from './library'
import { MAX_CUSTOM_RULES, RULE_GROUPS } from './types'

const Stored = z.object({
  v: z.literal(1),
  templateId: z.string().max(40),
  tone: z.string().max(300).default(''),
  rules: z.record(z.string().max(60), z.object({ enabled: z.boolean(), text: z.string().max(800).optional() })).default({}),
  custom: z.array(z.object({ group: z.enum(RULE_GROUPS), text: z.string().max(800) })).max(MAX_CUSTOM_RULES + 4).default([]),
  notes: z.string().max(2000).default(''),
  tools: z.array(z.enum(TOOL_IDS)).default([]),
  restrictions: z.object({ sensitiveBusiness: z.boolean(), volatilePricing: z.boolean() }).optional(),
})

export interface StoredBuilderConfig {
  templateId: string
  tone: string
  rules: Record<string, RuleChoice>
  custom: CustomRule[]
  notes: string
  tools: string[]
  restrictions: { sensitiveBusiness: boolean; volatilePricing: boolean }
}

export function parseBuilderConfig(raw: unknown): StoredBuilderConfig | null {
  const r = Stored.safeParse(raw)
  if (!r.success) return null
  const template = getTemplate(r.data.templateId)
  if (!template) return null
  const known = new Set(template.rules.map((x) => x.id))
  const rules: Record<string, RuleChoice> = {}
  for (const [id, c] of Object.entries(r.data.rules)) if (known.has(id)) rules[id] = c
  return {
    templateId: template.id,
    tone: r.data.tone,
    rules,
    custom: r.data.custom,
    notes: r.data.notes,
    tools: r.data.tools,
    restrictions: r.data.restrictions ?? template.restrictions,
  }
}
