import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkEnv, probeStatus, summarize, MIGRATION_PROBES } from '../src/lib/setup/checks'

test('credenciales: detecta lo que falta y no devuelve valores', () => {
  const env = { NEXT_PUBLIC_SUPABASE_URL: 'u', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'a', SUPABASE_SERVICE_ROLE_KEY: 's', NEXT_PUBLIC_APP_URL: 'https://x', GEMINI_API_KEY: 'SECRETO' }
  const c = checkEnv(env)
  assert.equal(c.find((x) => x.id === 'gemini')?.ok, true)
  assert.equal(c.find((x) => x.id === 'resend')?.ok, false)
  assert.equal(c.find((x) => x.id === 'google')?.ok, false)
  assert.doesNotMatch(JSON.stringify(c), /SECRETO/)
  assert.equal(checkEnv({}).filter((x) => x.level === 'required' && !x.ok).length, 3)
  assert.equal(checkEnv({ ...env, GOOGLE_SERVICE_ACCOUNT_JSON: '{malo' }).find((x) => x.id === 'google')?.ok, false)
})

test('migraciones: error de tabla/columna inexistente = falta; otros errores = no se sabe', () => {
  assert.equal(probeStatus(null), 'ok')
  assert.equal(probeStatus({ code: '42703' }), 'missing')
  assert.equal(probeStatus({ code: '42P01' }), 'missing')
  assert.equal(probeStatus({ code: 'PGRST205', message: 'Could not find the table' }), 'missing')
  assert.equal(probeStatus({ code: '57014', message: 'timeout' }), 'unknown')
})

test('resumen cuenta obligatorias y opcionales; hay una sonda por migración conocida', () => {
  const s = summarize(checkEnv({}), [{ level: 'required', status: 'missing' }, { level: 'optional', status: 'missing' }, { level: 'optional', status: 'unknown' }])
  assert.deepEqual(s, { requiredMissing: 4, optionalMissing: 6 })
  for (const id of ['010', '013', '014', '015', '016', '017', '018', '019', '020', '021']) assert.ok(MIGRATION_PROBES.some((p) => p.id === id))
})

test('Baileys: exige un secreto de 32+ caracteres y la dirección del servidor', () => {
  const ok = (env: Record<string, string>) => checkEnv(env).find((x) => x.id === 'baileys')?.ok
  assert.equal(ok({}), false)
  assert.equal(ok({ VORTEX_INTERNAL_SECRET: 'corto', BAILEYS_SERVER_URL: 'https://b.example.com' }), false)
  assert.equal(ok({ VORTEX_INTERNAL_SECRET: 'x'.repeat(32) }), false)
  assert.equal(ok({ VORTEX_INTERNAL_SECRET: 'x'.repeat(32), BAILEYS_SERVER_URL: 'https://b.example.com' }), true)
  assert.doesNotMatch(JSON.stringify(checkEnv({ VORTEX_INTERNAL_SECRET: 'SECRETO'.repeat(6), BAILEYS_SERVER_URL: 'https://b' })), /SECRETO/)
})

test('Push: exige las dos llaves VAPID y nunca las muestra', () => {
  const ok = (env: Record<string, string>) => checkEnv(env).find((x) => x.id === 'push')?.ok
  assert.equal(ok({}), false)
  assert.equal(ok({ VAPID_PUBLIC_KEY: 'pub' }), false)
  assert.equal(ok({ VAPID_PUBLIC_KEY: 'pub', VAPID_PRIVATE_KEY: 'priv' }), true)
  assert.doesNotMatch(JSON.stringify(checkEnv({ VAPID_PUBLIC_KEY: 'PUBLICA', VAPID_PRIVATE_KEY: 'PRIVADA' })), /PRIVADA|PUBLICA/)
})
