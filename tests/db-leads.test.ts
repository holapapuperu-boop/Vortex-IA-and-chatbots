// Migración 011 contra PostgreSQL real (PGlite): restricciones y aislamiento de las solicitudes de contacto.
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

const ORG_A = '11111111-1111-1111-1111-111111111111'
const ORG_B = '22222222-2222-2222-2222-222222222222'
const CONV_A = 'c1111111-1111-1111-1111-111111111111'
const CONV_A2 = 'c1111111-1111-1111-1111-111111111112'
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
    INSERT INTO conversations (id, organization_id) VALUES ('${CONV_A}', '${ORG_A}'), ('${CONV_A2}', '${ORG_A}'), ('${CONV_B}', '${ORG_B}');
  `)
  await db.exec(readFileSync('supabase/migrations/011_leads.sql', 'utf8'))
})
after(async () => { await db.close() })

describe('migración 011 (PostgreSQL real)', () => {
  it('guarda una solicitud válida con valores por defecto', async () => {
    await db.query(`INSERT INTO leads (organization_id, conversation_id, reason, name, phone) VALUES ($1, $2, 'venta', 'Ana', '+503 7000-1234')`, [ORG_A, CONV_A])
    const r = await db.query<{ status: string }>(`SELECT status FROM leads WHERE conversation_id = $1`, [CONV_A])
    assert.equal(r.rows[0].status, 'new')
  })
  it('una sola solicitud por conversación', async () => {
    await rejects(`INSERT INTO leads (organization_id, conversation_id, phone) VALUES ($1, $2, '70001234')`, [ORG_A, CONV_A])
  })
  it('no se puede ligar a una conversación de otro negocio', async () => {
    await rejects(`INSERT INTO leads (organization_id, conversation_id, phone) VALUES ($1, $2, '70001234')`, [ORG_A, CONV_B])
  })
  it('exige un medio de contacto y valida teléfono, correo y motivo', async () => {
    await rejects(`INSERT INTO leads (organization_id, conversation_id, name) VALUES ($1, $2, 'Sin contacto')`, [ORG_A, CONV_A2])
    await rejects(`INSERT INTO leads (organization_id, conversation_id, phone) VALUES ($1, $2, 'abc')`, [ORG_A, CONV_A2])
    await rejects(`INSERT INTO leads (organization_id, conversation_id, email) VALUES ($1, $2, 'no-es-correo')`, [ORG_A, CONV_A2])
    await rejects(`INSERT INTO leads (organization_id, conversation_id, phone, reason) VALUES ($1, $2, '70001234', 'hackeo')`, [ORG_A, CONV_A2])
    await db.query(`INSERT INTO leads (organization_id, conversation_id, email) VALUES ($1, $2, 'ana@correo.com')`, [ORG_A, CONV_A2])
  })
  it('handoff_reason solo admite motivos conocidos', async () => {
    await db.query(`UPDATE conversations SET handoff_reason = 'cita' WHERE id = $1`, [CONV_A])
    await rejects(`UPDATE conversations SET handoff_reason = 'otro-motivo' WHERE id = $1`, [CONV_A])
  })
  it('es segura de repetir y tiene RLS', async () => {
    await db.exec(readFileSync('supabase/migrations/011_leads.sql', 'utf8'))
    const r = await db.query<{ relrowsecurity: boolean }>(`SELECT relrowsecurity FROM pg_class WHERE relname = 'leads'`)
    assert.equal(r.rows[0].relrowsecurity, true)
  })
})
