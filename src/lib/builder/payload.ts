// Del formulario del constructor a la fila de `assistants`. Puro: aquí está TODA la lógica de seguridad (plantilla y reglas
// reconocidas, permisos del plan, topes), para probarla sin base de datos. La acción del servidor solo hace lo de red/datos.
import { z } from 'zod'
import { PROVIDER_IDS } from '../ai/catalog'
import { canCreateAnotherAssistant, TIERS, TOOL_IDS, validateAssistantConfig, type TierId } from '../assistant-config'
import { MAX_QUICK_REPLIES, MAX_QUICK_REPLY_CHARS, MAX_WELCOME_CHARS } from '../chat/config'
import { composeInstructions } from './compose'
import { getTemplate } from './library'
import { MAX_CUSTOM_RULE_CHARS, MAX_CUSTOM_RULES, MAX_NOTES_CHARS, MAX_RULE_CHARS, RULE_GROUPS } from './types'

export const BuilderPayloadSchema = z
  .object({
    organizationId: z.string().uuid(),
    templateId: z.string().min(1).max(40),
    assistantName: z.string().trim().min(2, 'El nombre del asistente es muy corto').max(60, 'El nombre del asistente es muy largo'),
    tone: z.string().trim().max(200).default(''),
    welcome: z.string().trim().max(MAX_WELCOME_CHARS, 'El saludo es muy largo').default(''),
    quickReplies: z.array(z.string().trim().max(MAX_QUICK_REPLY_CHARS, 'Un atajo es muy largo')).max(MAX_QUICK_REPLIES).default([]),
    rules: z.record(z.string().max(60), z.object({ enabled: z.boolean(), text: z.string().max(MAX_RULE_CHARS + 200).optional() }).strict()).default({}),
    custom: z.array(z.object({ group: z.enum(RULE_GROUPS), text: z.string().max(MAX_CUSTOM_RULE_CHARS + 200) }).strict()).max(MAX_CUSTOM_RULES + 4).default([]),
    notes: z.string().max(MAX_NOTES_CHARS + 200).default(''),
    tools: z.array(z.enum(TOOL_IDS)).max(TOOL_IDS.length).default([]),
    restrictions: z.object({ sensitiveBusiness: z.boolean(), volatilePricing: z.boolean() }).strict().optional(),
    description: z.string().trim().max(300).default(''),
    /** Si viene, se EDITA ese asistente (ya creado con el constructor) en vez de crear uno nuevo */
    assistantId: z.string().uuid().optional(),
    /** El administrador acepta crearlo aunque el negocio ya tenga todos los asistentes de su plan */
    overrideLimit: z.boolean().default(false),
  })
  .strict()

export type BuilderPayload = z.infer<typeof BuilderPayloadSchema>

export interface BuildContext {
  businessName: string
  tier: TierId
  existingAssistants: number
  provider: (typeof PROVIDER_IDS)[number]
  model: string
}

export interface AssistantRow {
  name: string
  description: string | null
  provider: string
  model: string
  system_instructions: string
  temperature: number
  status: 'draft'
  welcome_message: string | null
  quick_replies: string[]
}

export type BuildResult =
  | { ok: true; row: AssistantRow; builderConfig: Record<string, unknown>; warnings: string[]; assistantId: string | null }
  | { ok: false; error: string }

export function buildAssistantFromPayload(input: unknown, ctx: BuildContext): BuildResult {
  const parsed = BuilderPayloadSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' }
  const p = parsed.data

  const template = getTemplate(p.templateId)
  if (!template) return { ok: false, error: 'Plantilla desconocida' }

  if (!p.assistantId && !canCreateAnotherAssistant(ctx.tier, ctx.existingAssistants) && !p.overrideLimit) {
    return {
      ok: false,
      error: `Este negocio ya tiene ${ctx.existingAssistants} de ${TIERS[ctx.tier].maxAssistants} asistente(s) de su plan (${TIERS[ctx.tier].label}). Marca "crear igual" si es una excepción o sube de plan.`,
    }
  }

  const restrictions = p.restrictions ?? template.restrictions
  const composed = composeInstructions(template, { businessName: ctx.businessName, tone: p.tone || undefined, rules: p.rules, custom: p.custom, notes: p.notes })
  if (composed.problems.length > 0) return { ok: false, error: composed.problems[0] }

  // Permisos: lo decide el plan y las restricciones del negocio, no lo que mande el navegador
  const tools = [...new Set(p.tools)]
  const check = validateAssistantConfig(
    {
      schemaVersion: 1,
      name: p.assistantName,
      description: p.description || null,
      niche: template.label,
      personality: { tone: p.tone || template.tone, language: 'español' },
      instructions: composed.text,
      model: { provider: ctx.provider, model: ctx.model, temperature: 0.4 },
      tools,
      channels: ['web_chat', 'whatsapp'],
      restrictions,
    },
    ctx.tier
  )
  if (!check.ok) return { ok: false, error: check.issues[0]?.message ?? 'Configuración no permitida' }

  const quick = [...new Set(p.quickReplies.map((q) => q.trim()).filter(Boolean))].slice(0, MAX_QUICK_REPLIES)
  return {
    ok: true,
    assistantId: p.assistantId ?? null,
    warnings: check.warnings.map((w) => w.message),
    row: {
      name: p.assistantName,
      description: p.description || null,
      provider: ctx.provider,
      model: ctx.model,
      system_instructions: composed.text,
      temperature: 0.4,
      status: 'draft',
      welcome_message: p.welcome || template.welcome,
      quick_replies: quick.length > 0 ? quick : template.quickReplies,
    },
    builderConfig: {
      v: 1,
      templateId: template.id,
      tone: p.tone || template.tone,
      rules: p.rules,
      custom: p.custom,
      notes: p.notes,
      tools,
      restrictions,
    },
  }
}
