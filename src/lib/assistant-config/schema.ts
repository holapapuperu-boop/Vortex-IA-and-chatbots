// Contrato único Platform → Engine: la "Configuración de Asistente".
// La Platform (panel, constructor, IA que sugiere) SOLO escribe y valida esto.
// El Engine es el ÚNICO que la interpreta. El `organization_id` NO va dentro: lo fija el servidor al
// guardar/leer la versión, así una configuración nunca puede apuntar a otro negocio.
import { z } from 'zod'
import { PROVIDER_IDS } from '../ai/catalog'
import { TOOL_IDS } from './tools'

export const CONFIG_SCHEMA_VERSION = 1
export const CHANNEL_IDS = ['web_chat', 'whatsapp'] as const

export const AssistantConfigSchema = z
  .object({
    schemaVersion: z.literal(CONFIG_SCHEMA_VERSION),
    name: z.string().trim().min(1).max(80),
    description: z.string().trim().max(500).nullable().default(null),
    /** Rubro del negocio como texto libre (dato, nunca lógica) */
    niche: z.string().trim().max(120).nullable().default(null),
    personality: z
      .object({
        tone: z.string().trim().max(300).default('cercano y profesional'),
        language: z.string().trim().min(2).max(40).default('español'),
      })
      .strict()
      .default({}),
    instructions: z.string().trim().max(8000).default(''),
    model: z
      .object({
        provider: z.enum(PROVIDER_IDS),
        model: z.string().trim().min(1).max(120),
        temperature: z.number().min(0).max(1.5).default(0.4),
      })
      .strict(),
    tools: z.array(z.enum(TOOL_IDS)).max(TOOL_IDS.length).default([]),
    channels: z.array(z.enum(CHANNEL_IDS)).max(CHANNEL_IDS.length).default(['web_chat']),
    limits: z
      .object({
        maxUserMessagesPerConversation: z.number().int().min(1).max(200).default(40),
        maxMessageChars: z.number().int().min(50).max(4000).default(1000),
      })
      .strict()
      .default({}),
    restrictions: z
      .object({
        sensitiveBusiness: z.boolean().default(false),
        volatilePricing: z.boolean().default(false),
      })
      .strict()
      .default({}),
  })
  .strict()

export type AssistantConfig = z.infer<typeof AssistantConfigSchema>
