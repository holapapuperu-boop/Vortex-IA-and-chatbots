// Puente con lo que ya existe: arma una configuración v1 desde una fila actual de `assistants`,
// para que los asistentes de hoy funcionen sin migrar datos.
import type { ProviderId } from '../ai/catalog'
import { CONFIG_SCHEMA_VERSION, type AssistantConfig } from './schema'

export interface LegacyAssistantRow {
  name: string
  description: string | null
  provider: string
  model: string
  system_instructions: string | null
  temperature: number
  public_chat?: boolean
}

export function configFromLegacyAssistant(row: LegacyAssistantRow): AssistantConfig {
  return {
    schemaVersion: CONFIG_SCHEMA_VERSION,
    name: row.name,
    description: row.description,
    niche: null,
    personality: { tone: 'cercano y profesional', language: 'español' },
    instructions: row.system_instructions ?? '',
    model: { provider: row.provider as ProviderId, model: row.model, temperature: row.temperature },
    // Los asistentes de hoy solo transfieren a una persona y responden con su conocimiento.
    tools: ['avisar_persona', 'info_sucursales'],
    channels: row.public_chat ? ['web_chat'] : [],
    limits: { maxUserMessagesPerConversation: 40, maxMessageChars: 1000 },
    restrictions: { sensitiveBusiness: false, volatilePricing: false },
  }
}
