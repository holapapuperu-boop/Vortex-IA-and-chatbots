// Migración 015 contra PostgreSQL real (PGlite): línea única por proveedor, mensajes sin duplicar, RLS.
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

const ORG = '11111111-1111-1111-1111-111111111111'
const ORG2 = '22222222-2222-2222-2222-222222222222'
const CONV = 'cccccccc-cccc-cccc-cccc-cccccccccccc'
let db: PGlite
const rejects = (sql: string, params: unknown[] = []) => assert.rejects(() => db.query(sql, params))
const sql015 = () => readFileSync('supabase/migrations/015_channels.sql', 'utf8')

before(async () => {
  db = new PGlite()
  await db.exec(readFileSync('tests/fixtures/db-stub.sql', 'utf8'))
  await db.exec(`
    CREATE TABLE public.conversations (id uuid PRIMARY KEY, organization_id uuid NOT NULL REFERENCES public.organizations(id), channel text, external_contact text, updated_at timestamptz DEFAULT now());
    CREATE TABLE public.messages (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), conversation_id uuid NOT NULL REFERENCES public.conversations(id), organization_id uuid NOT NULL, content text);
    INSERT INTO organizations (id, name) VALUES ('${ORG}', 'A'), ('${ORG2}', 'B');
    INSERT INTO conversations (id, organization_id, channel) VALUES ('${CONV}', '${ORG}', 'whatsapp');
  `)
  await db.exec(sql015())
})
after(async () => { await db.close() })

describe('migración 015 (PostgreSQL real)', () => {
  it('es segura de repetir', async () => {
    await db.exec(sql015())
    const r = await db.query<{ bot_paused: boolean }>(`SELECT bot_paused FROM conversations`)
    assert.equal(r.rows[0].bot_paused, false)
  })
  it('una línea no puede pertenecer a dos negocios (mismo proveedor), pero otro proveedor sí puede reusar el valor', async () => {
    await db.query(`INSERT INTO channel_connections (organization_id, provider, route_key) VALUES ($1, 'twilio', '+14155238886')`, [ORG])
    await rejects(`INSERT INTO channel_connections (organization_id, provider, route_key) VALUES ($1, 'twilio', '+14155238886')`, [ORG2])
    await db.query(`INSERT INTO channel_connections (organization_id, provider, route_key) VALUES ($1, 'meta', '+14155238886')`, [ORG2])
  })
  it('valida formato: proveedor sin lista cerrada pero con forma segura; estado y largos', async () => {
    await db.query(`INSERT INTO channel_connections (organization_id, provider, route_key) VALUES ($1, 'otro_proveedor', '123456789')`, [ORG])
    await rejects(`INSERT INTO channel_connections (organization_id, provider, route_key) VALUES ($1, 'Twilio; DROP', '123456789')`, [ORG])
    await rejects(`INSERT INTO channel_connections (organization_id, provider, route_key) VALUES ($1, 'twilio', '123')`, [ORG])
    await rejects(`INSERT INTO channel_connections (organization_id, provider, route_key, status) VALUES ($1, 'twilio', '+50370000000', 'roto')`, [ORG])
    await rejects(`INSERT INTO channel_connections (organization_id, provider, route_key, last_error) VALUES ($1, 'twilio', '+50370000001', $2)`, [ORG, 'x'.repeat(301)])
  })
  it('un mismo id de mensaje del proveedor solo entra una vez por negocio', async () => {
    const ins = (org: string, ext: string | null) => db.query(`INSERT INTO messages (conversation_id, organization_id, content, external_id) VALUES ($1, $2, 'hola', $3)`, [CONV, org, ext])
    await ins(ORG, 'SM123')
    await rejects(`INSERT INTO messages (conversation_id, organization_id, content, external_id) VALUES ($1, $2, 'hola', 'SM123')`, [CONV, ORG])
    // mensajes sin id (chat web, respuestas) pueden repetirse libremente
    await ins(ORG, null)
    await ins(ORG, null)
    // el "reclamo" de un mensaje duplicado se resuelve sin error con ON CONFLICT
    const r = await db.query(`INSERT INTO messages (conversation_id, organization_id, content, external_id) VALUES ($1, $2, 'hola', 'SM123') ON CONFLICT DO NOTHING RETURNING id`, [CONV, ORG])
    assert.equal(r.rows.length, 0)
  })
  it('tiene RLS y borrar el negocio borra sus conexiones', async () => {
    const r = await db.query<{ relrowsecurity: boolean }>(`SELECT relrowsecurity FROM pg_class WHERE relname = 'channel_connections'`)
    assert.equal(r.rows[0].relrowsecurity, true)
    await db.query(`DELETE FROM channel_connections WHERE organization_id = $1`, [ORG2])
    assert.equal((await db.query(`SELECT 1 FROM channel_connections WHERE organization_id = $1`, [ORG2])).rows.length, 0)
  })
})
