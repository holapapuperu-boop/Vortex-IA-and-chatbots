// Migración 012 contra PostgreSQL real (PGlite).
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

const ORG_A = '11111111-1111-1111-1111-111111111111'
const ORG_B = '22222222-2222-2222-2222-222222222222'
const CONV_A = 'c1111111-1111-1111-1111-111111111111'
const CONV_B = 'c2222222-2222-2222-2222-222222222222'
let db: PGlite
const rejects = (sql: string, params: unknown[] = []) => assert.rejects(() => db.query(sql, params))

before(async () => {
  db = new PGlite()
  await db.exec(readFileSync('tests/fixtures/db-stub.sql', 'utf8'))
  await db.exec(`
    CREATE TABLE public.conversations (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES public.organizations(id),
      status text NOT NULL DEFAULT 'open');
    INSERT INTO organizations (id, name) VALUES ('${ORG_A}', 'A'), ('${ORG_B}', 'B');
    INSERT INTO conversations (id, organization_id) VALUES ('${CONV_A}', '${ORG_A}'), ('${CONV_B}', '${ORG_B}');
  `)
  await db.exec(readFileSync('supabase/migrations/012_unanswered_questions.sql', 'utf8'))
})
after(async () => { await db.close() })

describe('migración 012 (PostgreSQL real)', () => {
  it('guarda una pregunta con estado "open" por defecto', async () => {
    await db.query(`INSERT INTO unanswered_questions (organization_id, conversation_id, question, reason) VALUES ($1, $2, 'tienen cremas?', 'consulta')`, [ORG_A, CONV_A])
    const r = await db.query<{ status: string }>(`SELECT status FROM unanswered_questions`)
    assert.equal(r.rows[0].status, 'open')
  })
  it('una por conversación, motivo y estado válidos, sin textos vacíos o enormes', async () => {
    await rejects(`INSERT INTO unanswered_questions (organization_id, conversation_id, question) VALUES ($1, $2, 'otra')`, [ORG_A, CONV_A])
    await rejects(`INSERT INTO unanswered_questions (organization_id, conversation_id, question, reason) VALUES ($1, $2, 'x', 'venta')`, [ORG_B, CONV_B])
    await rejects(`INSERT INTO unanswered_questions (organization_id, conversation_id, question) VALUES ($1, $2, '   ')`, [ORG_B, CONV_B])
    await rejects(`INSERT INTO unanswered_questions (organization_id, conversation_id, question) VALUES ($1, $2, $3)`, [ORG_B, CONV_B, 'x'.repeat(501)])
    await rejects(`UPDATE unanswered_questions SET status = 'borrada'`)
  })
  it('no se puede ligar a una conversación de otro negocio', async () => {
    await rejects(`INSERT INTO unanswered_questions (organization_id, conversation_id, question) VALUES ($1, $2, 'x')`, [ORG_A, CONV_B])
  })
  it('es segura de repetir y tiene RLS', async () => {
    await db.exec(readFileSync('supabase/migrations/012_unanswered_questions.sql', 'utf8'))
    const r = await db.query<{ relrowsecurity: boolean }>(`SELECT relrowsecurity FROM pg_class WHERE relname = 'unanswered_questions'`)
    assert.equal(r.rows[0].relrowsecurity, true)
  })
})
