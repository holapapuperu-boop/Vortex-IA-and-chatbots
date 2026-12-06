/**
 * VORTEX Engine — crea (o actualiza) negocios de DEMOSTRACIÓN a partir de plantillas.
 *
 * Uso:
 *   npm run seed:demo -- optica                 un negocio
 *   npm run seed:demo -- optica veterinaria     varios
 *   npm run seed:demo -- --all                  todas las plantillas
 *   npm run seed:demo -- optica --yes           sin pedir confirmación
 *
 * Plantillas disponibles: ver scripts/templates/index.ts (cada una es solo un archivo de datos).
 *
 * Requisitos:
 *   - .env.local con NEXT_PUBLIC_SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY
 *   - La migración 006_public_chat.sql ya aplicada en Supabase
 *
 * Es seguro ejecutarlo varias veces: actualiza lo que ya existe en lugar de duplicarlo.
 * Cada negocio queda en {NEXT_PUBLIC_APP_URL}/chat/{slug}.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import * as readline from 'node:readline'
import type { Database } from '../src/types/database'
import { DEFAULT_PROVIDER_ID, getProviderMeta } from '../src/lib/ai/catalog'
import { TEMPLATES, type BusinessTemplate } from './templates'

const TRIAL_DAYS = 60

type Db = SupabaseClient<Database>

async function confirm(message: string): Promise<boolean> {
  if (process.argv.includes('--yes')) return true
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
  const answer: string = await new Promise((resolve) => rl.question(message, resolve))
  rl.close()
  return ['si', 'sí', 's', 'y', 'yes'].includes(answer.trim().toLowerCase())
}

function die(message: string): never {
  console.error(`\n❌ ${message}`)
  process.exit(1)
}

async function seedTemplate(db: Db, tpl: BusinessTemplate, plan: { id: string }, periodStart: Date, periodEnd: Date) {
  const { org: o, assistant: a } = tpl

  // 1) Organización
  const { data: org, error: orgError } = await db
    .from('organizations')
    .upsert({ ...o, timezone: 'America/El_Salvador', currency: 'USD', status: 'active' }, { onConflict: 'slug' })
    .select('id')
    .single()
  if (orgError || !org) die(`[${o.slug}] No se pudo crear la organización: ${orgError?.message}`)

  // 2) Suscripción de prueba (sin ella la cuota bloquea el chat)
  const subscription = {
    organization_id: org.id,
    plan_id: plan.id,
    status: 'trialing',
    current_period_start: periodStart.toISOString(),
    current_period_end: periodEnd.toISOString(),
    cancel_at_period_end: false,
  }
  const { data: existingSub } = await db.from('subscriptions').select('id').eq('organization_id', org.id).maybeSingle()
  const subResult = existingSub
    ? await db.from('subscriptions').update(subscription).eq('id', existingSub.id)
    : await db.from('subscriptions').insert(subscription)
  if (subResult.error) die(`[${o.slug}] No se pudo crear la suscripción: ${subResult.error.message}`)

  // 3) Asistente (público para el chat web)
  const provider = getProviderMeta(DEFAULT_PROVIDER_ID)
  if (!provider) die('Proveedor por defecto desconocido')
  const assistant = {
    organization_id: org.id,
    name: a.name,
    description: a.description,
    provider: provider.id,
    model: provider.defaultModel,
    system_instructions: a.instructions,
    temperature: a.temperature ?? 0.4,
    status: 'active',
    public_chat: true,
    welcome_message: a.welcome_message ?? null,
    quick_replies: a.quick_replies ?? [],
  }
  const { data: existingAssistant } = await db
    .from('assistants')
    .select('id')
    .eq('organization_id', org.id)
    .eq('name', a.name)
    .maybeSingle()
  const assistantResult = existingAssistant
    ? await db.from('assistants').update(assistant).eq('id', existingAssistant.id)
    : await db.from('assistants').insert(assistant)
  if (assistantResult.error) {
    die(`[${o.slug}] No se pudo crear el asistente: ${assistantResult.error.message}\n   ¿Aplicaste la migración 006_public_chat.sql en Supabase?`)
  }

  // 4) Conocimiento (compartido por todos los asistentes del negocio: assistant_id = null)
  for (const entry of tpl.knowledge) {
    const row = { organization_id: org.id, assistant_id: null, status: 'active', ...entry }
    const { data: existing } = await db
      .from('knowledge_entries')
      .select('id')
      .eq('organization_id', org.id)
      .eq('title', entry.title)
      .maybeSingle()
    const result = existing
      ? await db.from('knowledge_entries').update(row).eq('id', existing.id)
      : await db.from('knowledge_entries').insert(row)
    if (result.error) die(`[${o.slug}] No se pudo guardar "${entry.title}": ${result.error.message}`)
  }
}

async function main() {
  const args = process.argv.slice(2).filter((a) => !a.startsWith('--'))
  const names = process.argv.includes('--all') ? Object.keys(TEMPLATES) : args
  if (names.length === 0) die(`Indica qué negocio crear. Plantillas disponibles: ${Object.keys(TEMPLATES).join(', ')} (o usa --all)`)
  const unknown = names.filter((n) => !TEMPLATES[n])
  if (unknown.length > 0) die(`Plantilla desconocida: ${unknown.join(', ')}. Disponibles: ${Object.keys(TEMPLATES).join(', ')}`)

  const { config } = await import('dotenv')
  config({ path: '.env.local' })

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key || key.startsWith('your-')) {
    die('Faltan NEXT_PUBLIC_SUPABASE_URL y/o SUPABASE_SERVICE_ROLE_KEY en .env.local')
  }

  console.log('\n🚀 VORTEX Engine — negocios de demostración')
  console.log(`   Proyecto de Supabase: ${url}`)
  for (const n of names) {
    const t = TEMPLATES[n]
    console.log(`   • ${t.org.name} (/chat/${t.org.slug}) — asistente "${t.assistant.name}", ${t.knowledge.length} entradas de conocimiento`)
  }
  console.log('   Se crea o actualiza cada negocio con una suscripción de prueba.\n')
  if (!(await confirm('¿Continuar? (escribe "si"): '))) die('Cancelado. No se modificó nada.')

  const db = createClient<Database>(url, key, { auth: { autoRefreshToken: false, persistSession: false } })

  const { data: plan } = await db.from('plans').select('id').eq('name', 'Básico').maybeSingle()
  if (!plan) die('No existe el plan "Básico". ¿Se aplicó la migración 001?')

  const now = new Date()
  const periodEnd = new Date(now.getTime() + TRIAL_DAYS * 24 * 60 * 60 * 1000)

  for (const n of names) await seedTemplate(db, TEMPLATES[n], plan, now, periodEnd)

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
  console.log('\n✅ Listo.')
  for (const n of names) console.log(`   ${TEMPLATES[n].org.name}: ${appUrl}/chat/${TEMPLATES[n].org.slug}`)
  console.log(`   Suscripciones de prueba válidas hasta ${periodEnd.toLocaleDateString('es-SV')} (vuelve a ejecutar el script para renovarlas).`)
  console.log('   Recuerda configurar GEMINI_API_KEY en .env.local para que los asistentes puedan responder.\n')
}

main().catch((err) => die(String(err)))
