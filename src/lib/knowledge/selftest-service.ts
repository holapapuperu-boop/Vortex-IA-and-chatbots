import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { describeAIError, generateAssistantReply } from '@/lib/ai/engine'
import { retrieveContext } from './retrieve'
import { buildTestQuestions, evaluateGeneral, evaluateReply, type TestCase, type TestItem } from './selftest'

export interface TestRow {
  id: string
  kind: TestCase['kind']
  question: string
  pass: boolean
  reason: string
  reply: string
}

export interface SelfTestRun {
  total: number
  passed: number
  /** Preguntas que no alcanzaron a correr por tiempo */
  skipped: number
  rows: TestRow[]
  error?: string
}

/** No se arranca una tanda nueva pasado este tiempo, y ninguna tanda pasa del tope duro (Vercel corta a los 60 s). */
const BUDGET_MS = 25_000
const HARD_CAP_MS = 52_000
const PARALLEL = 5

/**
 * Corre las preguntas de prueba contra UN asistente real (misma búsqueda y mismo prompt que el chat público).
 * No escribe en usage_records: es un gasto de VORTEX, no mensajes del negocio.
 */
export async function runAssistantSelfTest(orgId: string, assistantId: string): Promise<SelfTestRun> {
  const admin = createAdminClient()
  const empty: SelfTestRun = { total: 0, passed: 0, skipped: 0, rows: [] }

  const [{ data: assistant }, { data: org }] = await Promise.all([
    admin.from('assistants').select('*').eq('id', assistantId).eq('organization_id', orgId).maybeSingle(),
    admin.from('organizations').select('*').eq('id', orgId).maybeSingle(),
  ])
  if (!assistant || !org) return { ...empty, error: 'Asistente no encontrado' }

  const { data: knowledge } = await admin
    .from('knowledge_entries')
    .select('title, content, category')
    .eq('organization_id', orgId)
    .eq('status', 'active')
    .or(`assistant_id.is.null,assistant_id.eq.${assistantId}`)
    .order('created_at', { ascending: true })

  type CatRow = { name: string; price: number | null; available: boolean; synonyms?: string | null }
  const scope = (cols: string) =>
    admin.from('catalog_items').select(cols).eq('organization_id', orgId).eq('status', 'active')
      .or(`assistant_id.is.null,assistant_id.eq.${assistantId}`).order('name').limit(200)
  let cat = (await scope('name, price, available, synonyms')) as unknown as { data: CatRow[] | null; error: unknown }
  if (cat.error) cat = (await scope('name, price, available')) as unknown as typeof cat // migración 013 sin aplicar
  const items: TestItem[] = (cat.data ?? []).map((r) => ({
    name: r.name, price: r.price === null ? null : Number(r.price), available: r.available, synonyms: r.synonyms ?? '',
  }))

  const cases = buildTestQuestions(items)
  if (cases.length === 0) return { ...empty, error: 'Este negocio no tiene productos para armar preguntas de prueba.' }
  const names = items.map((i) => i.name)

  const started = Date.now()
  const rows: TestRow[] = []
  let skipped = 0
  for (let i = 0; i < cases.length; i += PARALLEL) {
    const wave = cases.slice(i, i + PARALLEL)
    if (Date.now() - started > BUDGET_MS) { skipped += cases.length - i; break }
    const hardCap = Math.max(5_000, HARD_CAP_MS - (Date.now() - started))
    const withCap = (tc: TestCase, p: Promise<TestRow>) =>
      Promise.race([
        p,
        new Promise<TestRow>((resolve) =>
          setTimeout(() => resolve({ id: tc.id, kind: tc.kind, question: tc.question, pass: false, reason: 'La IA tardó demasiado en responder.', reply: '' }), hardCap)
        ),
      ])
    const out = await Promise.all(wave.map((tc) => withCap(tc, (async (): Promise<TestRow> => {
      try {
        const retrieved = await retrieveContext(orgId, assistantId, tc.question).catch(() => null)
        const res = await generateAssistantReply({
          organization: org, assistant, knowledge: knowledge ?? [], retrieved: retrieved ?? undefined,
          history: [{ role: 'user', content: tc.question }],
        })
        const v = tc.kind === 'general' ? evaluateGeneral(res.text, names) : evaluateReply(tc, res.text, res.handoff)
        return { id: tc.id, kind: tc.kind, question: tc.question, pass: v.pass, reason: v.reason, reply: res.text.slice(0, 600) }
      } catch (err) {
        console.error('[selftest]', err)
        return { id: tc.id, kind: tc.kind, question: tc.question, pass: false, reason: describeAIError(err, 'admin'), reply: '' }
      }
    })())))
    rows.push(...out)
  }

  return { total: rows.length, passed: rows.filter((r) => r.pass).length, skipped, rows }
}
