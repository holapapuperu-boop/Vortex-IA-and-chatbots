// Migración 018 contra PostgreSQL real (PGlite).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, describe, it } from 'node:test'
import { PGlite } from '@electric-sql/pglite'

let db: PGlite
const sql = () => readFileSync('supabase/migrations/018_assistant_builder.sql', 'utf8')

before(async () => {
  db = new PGlite()
  await db.exec(`CREATE TABLE public.assistants (id serial PRIMARY KEY, name text); INSERT INTO public.assistants (name) VALUES ('a');`)
  await db.exec(sql())
})
after(async () => { await db.close() })

describe('migración 018', () => {
  it('es segura de repetir y no toca los datos', async () => {
    await db.exec(sql())
    const r = await db.query<{ builder_config: unknown }>(`SELECT builder_config FROM assistants`)
    assert.equal(r.rows.length, 1)
    assert.equal(r.rows[0].builder_config, null)
  })
  it('acepta un objeto y rechaza lo que no es objeto o es enorme', async () => {
    await db.query(`UPDATE assistants SET builder_config = $1::jsonb`, [JSON.stringify({ v: 1, templateId: 'optica' })])
    await assert.rejects(() => db.query(`UPDATE assistants SET builder_config = '[1,2]'::jsonb`))
    await assert.rejects(() => db.query(`UPDATE assistants SET builder_config = $1::jsonb`, [JSON.stringify({ x: 'a'.repeat(31000) })]))
  })
})
