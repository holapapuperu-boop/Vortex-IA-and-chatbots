// Migración 014 contra PostgreSQL real (PGlite): marcas de "ya avisé" que solo se pueden reclamar una vez y el historial.
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

const ORG = '11111111-1111-1111-1111-111111111111'
const CONV = 'cccccccc-cccc-cccc-cccc-cccccccccccc'
let db: PGlite
const rejects = (sql: string, params: unknown[] = []) => assert.rejects(() => db.query(sql, params))

before(async () => {
  db = new PGlite()
  await db.exec(readFileSync('tests/fixtures/db-stub.sql', 'utf8'))
  // Tablas mínimas que la 014 amplía (en la base real las crean 001 y 011)
  await db.exec(`
    ALTER TABLE public.organizations ADD COLUMN IF NOT EXISTS slug text;
    CREATE TABLE public.conversations (id uuid PRIMARY KEY, organization_id uuid NOT NULL REFERENCES public.organizations(id));
    CREATE TABLE public.leads (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, conversation_id uuid NOT NULL UNIQUE);
    INSERT INTO organizations (id, name) VALUES ('${ORG}', 'A');
    INSERT INTO conversations (id, organization_id) VALUES ('${CONV}', '${ORG}');
    INSERT INTO leads (organization_id, conversation_id) VALUES ('${ORG}', '${CONV}');
  `)
  await db.exec(readFileSync('supabase/migrations/014_notifications.sql', 'utf8'))
})
after(async () => { await db.close() })

describe('migración 014 (PostgreSQL real)', () => {
  it('es segura de repetir y conserva los datos', async () => {
    await db.exec(readFileSync('supabase/migrations/014_notifications.sql', 'utf8'))
    const r = await db.query<{ notify_leads: boolean }>(`SELECT notify_leads FROM organizations`)
    assert.equal(r.rows[0].notify_leads, true, 'por defecto activado')
  })
  it('la marca de transferencia solo se puede reclamar UNA vez (nada de correos dobles)', async () => {
    const claim = () => db.query(`UPDATE conversations SET handoff_notified_at = now() WHERE id = $1 AND organization_id = $2 AND handoff_notified_at IS NULL RETURNING id`, [CONV, ORG])
    assert.equal((await claim()).rows.length, 1)
    assert.equal((await claim()).rows.length, 0)
    // Si el envío falla se devuelve la marca y se puede reintentar
    await db.query(`UPDATE conversations SET handoff_notified_at = NULL WHERE id = $1`, [CONV])
    assert.equal((await claim()).rows.length, 1)
  })
  it('la marca de datos de contacto también es de una sola vez, y solo en su negocio', async () => {
    const claim = (org: string) => db.query(`UPDATE leads SET notified_at = now() WHERE conversation_id = $1 AND organization_id = $2 AND notified_at IS NULL RETURNING id`, [CONV, org])
    assert.equal((await claim('99999999-9999-9999-9999-999999999999')).rows.length, 0, 'otro negocio no reclama')
    assert.equal((await claim(ORG)).rows.length, 1)
    assert.equal((await claim(ORG)).rows.length, 0)
  })
  it('historial: valores válidos, sin direcciones de correo, con límites', async () => {
    await db.query(`INSERT INTO notification_log (organization_id, conversation_id, kind, status, recipients) VALUES ($1, $2, 'handoff', 'sent', 2)`, [ORG, CONV])
    await db.query(`INSERT INTO notification_log (organization_id, kind, status, recipients, error) VALUES ($1, 'test', 'failed', 0, 'Resend respondió 403')`, [ORG])
    await rejects(`INSERT INTO notification_log (organization_id, kind, status) VALUES ($1, 'spam', 'sent')`, [ORG])
    await rejects(`INSERT INTO notification_log (organization_id, kind, status) VALUES ($1, 'test', 'quemado')`, [ORG])
    await rejects(`INSERT INTO notification_log (organization_id, kind, status, recipients) VALUES ($1, 'test', 'sent', -1)`, [ORG])
    await rejects(`INSERT INTO notification_log (organization_id, kind, status, error) VALUES ($1, 'test', 'failed', $2)`, [ORG, 'x'.repeat(301)])
  })
  it('el historial tiene RLS (solo admin lee) y sobrevive si se borra la conversación', async () => {
    const r = await db.query<{ relrowsecurity: boolean }>(`SELECT relrowsecurity FROM pg_class WHERE relname = 'notification_log'`)
    assert.equal(r.rows[0].relrowsecurity, true)
    await db.query(`DELETE FROM conversations WHERE id = $1`, [CONV])
    const kept = await db.query<{ conversation_id: string | null }>(`SELECT conversation_id FROM notification_log WHERE kind = 'handoff'`)
    assert.equal(kept.rows[0].conversation_id, null, 'al borrar la conversación el historial se conserva')
  })
})
