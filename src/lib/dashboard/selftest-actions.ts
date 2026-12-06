'use server'

// Banco de preguntas de prueba antes de publicar un asistente. SOLO administradores de VORTEX.
import { z } from 'zod'
import type { ActionResult } from '@/lib/auth/actions'
import { runAssistantSelfTest, type SelfTestRun } from '@/lib/knowledge/selftest-service'
import { requirePlatformAdmin } from './require-admin'

const Input = z.object({ organization_id: z.string().uuid(), assistant_id: z.string().uuid() })

export async function runSelfTestAction(_prev: ActionResult<SelfTestRun>, formData: FormData): Promise<ActionResult<SelfTestRun>> {
  if (!(await requirePlatformAdmin())) return { success: false, error: 'Solo los administradores de VORTEX pueden hacer esto' }
  const parsed = Input.safeParse({ organization_id: formData.get('organization_id'), assistant_id: formData.get('assistant_id') })
  if (!parsed.success) return { success: false, error: 'Elige un asistente' }
  const run = await runAssistantSelfTest(parsed.data.organization_id, parsed.data.assistant_id)
  if (run.error) return { success: false, error: run.error }
  return { success: true, data: run }
}
