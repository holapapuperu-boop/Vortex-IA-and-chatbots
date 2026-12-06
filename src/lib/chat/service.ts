import 'server-only'
import { describeAIError, generateAssistantReply } from '@/lib/ai/engine'
import { getMessageQuota, recordUsage } from '@/lib/ai/quota'
import { resolvePublicAssistant, runLeadCapture, runPublicChat, type ChatResult, type LeadResult } from './core'
import { scheduleNotice } from '@/lib/notify/service'
import { createSupabaseChatStore } from './store'

export type { ChatResult, LeadResult }

/** Datos públicos del asistente de un negocio (para la página /chat/[slug]); null si no está expuesto. */
export async function getPublicAssistant(slug: string) {
  return resolvePublicAssistant(createSupabaseChatStore(), slug)
}

export async function handlePublicChat(input: {
  slug: string
  message: string
  conversationId?: string
  sessionToken?: string
}): Promise<ChatResult> {
  return runPublicChat(
    {
      store: createSupabaseChatStore(),
      quota: getMessageQuota,
      generate: generateAssistantReply,
      recordUsage,
      describeError: describeAIError,
      notify: scheduleNotice,
    },
    input
  )
}

export async function handleLeadCapture(input: Parameters<typeof runLeadCapture>[1]): Promise<LeadResult> {
  return runLeadCapture(createSupabaseChatStore(), input, scheduleNotice)
}
