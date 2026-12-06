import 'server-only'
import { after } from 'next/server'
import { describeAIError, generateAssistantReply } from '@/lib/ai/engine'
import { getMessageQuota, recordUsage } from '@/lib/ai/quota'
import { scheduleNotice } from '@/lib/notify/service'
import { scheduleUnattended } from '@/lib/notify/unattended'
import { createSupabaseChatStore } from '@/lib/chat/store'
import { BaileysProvider } from './baileys'
import { handleInbound, type ChannelDeps } from './core'
import { claimTurn, completeTurn, downloadMedia, failTurn } from './inbox'
import { getAdapter } from './registry'
import { createSupabaseChannelStore } from './store'
import { buildTurnPayload, isFinalOutcome } from './turns'
import type { InboundMessage, SendInput, SendResult } from './types'

/** Envío por el proveedor de la conexión, con las claves del entorno. */
export async function sendViaProvider(provider: string, input: SendInput): Promise<SendResult> {
  const adapter = getAdapter(provider)
  if (!adapter) return { ok: false, error: `Proveedor desconocido: ${provider}` }
  return adapter.send(input, process.env)
}

function buildDeps(): ChannelDeps {
  return {
    chat: {
      store: createSupabaseChatStore(),
      quota: getMessageQuota,
      generate: generateAssistantReply,
      recordUsage,
      describeError: describeAIError,
      notify: scheduleNotice,
    },
    channels: createSupabaseChannelStore(),
    send: sendViaProvider,
    notifyUnattended: scheduleUnattended,
  }
}

async function processAll(messages: InboundMessage[]) {
  const deps = buildDeps()
  for (const m of messages) {
    const r = await handleInbound(deps, m)
    // Solo se registra lo que el administrador debe poder ver en los registros de Vercel (nunca el contenido del mensaje)
    if (r.outcome !== 'replied') console.warn(`[canales] ${m.provider} ${m.externalId}: ${r.outcome}${r.detail ? ` (${r.detail})` : ''}`)
  }
}

/** Programa el procesamiento para DESPUÉS de responderle al proveedor (que espera pocos segundos y reintenta si tardas). */
export function scheduleInbound(messages: InboundMessage[]): void {
  try {
    after(() => processAll(messages))
  } catch {
    void processAll(messages)
  }
}

/** Dirección pública del webhook de un proveedor (la que se pega en el panel del proveedor). */
export function webhookUrl(provider: string): string {
  const base = (process.env.NEXT_PUBLIC_APP_URL?.trim() || 'http://localhost:3000').replace(/\/+$/, '')
  return `${base}/api/channels/${provider}/webhook`
}

export type TurnResult = 'skipped' | 'done' | 'retry' | 'failed'

/**
 * Atiende un turno de WhatsApp (Baileys) de la cola persistente: lo reclama (candado), arma el mensaje (bajando de Storage
 * los archivos pesados), lo procesa con el motor de siempre y lo cierra. Cualquier fallo lo deja reprogramado; si esta
 * función no llega a terminar (Vercel la corta), el candado vence y el barrido de recuperación del VPS lo vuelve a despertar.
 */
export async function processTurn(orgId: string, turnId: string): Promise<TurnResult> {
  const claimed = await claimTurn(orgId, turnId)
  if (!claimed) return 'skipped' // ya lo atendió, lo atiende otro, o aún no toca
  const { rows, attempts } = claimed
  try {
    const payload = await buildTurnPayload(rows, downloadMedia)
    const [msg] = new BaileysProvider().normalizeIncomingPayload(payload)
    const r = await handleInbound(buildDeps(), { ...msg, resume: true })
    if (r.outcome !== 'replied') console.warn(`[whatsapp] turno ${turnId.slice(0, 8)}: ${r.outcome}${r.detail ? ` (${r.detail})` : ''}`)
    if (isFinalOutcome(r.outcome)) {
      await completeTurn(orgId, turnId, rows)
      return 'done'
    }
    return await failTurn(orgId, turnId, rows, attempts, `${r.outcome}${r.detail ? `: ${r.detail}` : ''}`) === 'retry' ? 'retry' : 'failed'
  } catch (err) {
    return (await failTurn(orgId, turnId, rows, attempts, err instanceof Error ? err.message : String(err))) === 'retry' ? 'retry' : 'failed'
  }
}

/** Atiende el turno DESPUÉS de responderle al VPS. No es la única red de seguridad: ver `processTurn`. */
export function scheduleTurn(orgId: string, turnId: string): void {
  const run = () => processTurn(orgId, turnId).catch((err) => console.error('[whatsapp] error atendiendo un turno:', err instanceof Error ? err.message : err))
  try {
    after(run)
  } catch {
    void run()
  }
}
