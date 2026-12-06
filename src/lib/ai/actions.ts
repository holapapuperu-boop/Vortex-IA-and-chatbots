'use server'

import { requireAdmin } from '@/lib/auth/guards'
import type { ActionResult } from '@/lib/auth/actions'
import { getProviderMeta } from './catalog'
import { callProvider } from './providers'
import { describeAIError } from './engine'

/** Solo administradores: hace una llamada mínima para comprobar que la API key y el modelo funcionan. */
export async function testProviderAction(
  providerId: string,
  model?: string
): Promise<ActionResult<{ ms: number; sample: string; model: string }>> {
  const auth = await requireAdmin()
  if (!auth) return { success: false, error: 'Sin permisos' }

  const meta = getProviderMeta(providerId)
  if (!meta) return { success: false, error: 'Proveedor desconocido' }

  const modelToUse = model?.trim() || meta.defaultModel
  const started = Date.now()

  try {
    const result = await callProvider(meta.id, {
      model: modelToUse,
      system: 'Responde con una sola palabra.',
      messages: [{ role: 'user', content: 'Di "listo".' }],
      temperature: 0,
      maxTokens: 20,
      signal: AbortSignal.timeout(20_000),
    })
    return { success: true, data: { ms: Date.now() - started, sample: result.text.slice(0, 80), model: modelToUse } }
  } catch (err) {
    return { success: false, error: describeAIError(err, 'admin') }
  }
}
