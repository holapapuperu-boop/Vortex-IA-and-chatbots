// Migración 021 contra PostgreSQL real (PGlite): marcas de "sin atender", avisos que se reclaman una sola vez y suscripciones push.
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

const ORG = '11111111-1111-1111-1111-111111111111'
const USER = '99999999-9999-9999-9999-999999999999'
const CONV = 'cccccccc-cccc-cccc-cccc-cccccccccccc'
let db: PGlite
const rejects = (sql: string, params: unknown[] = []) => assert.rejects(() => db.query(sql, params))

before(async () => {
  db = new PGlite()
  await db.exec(readFileSync('tests/fixtures/db-stub.sql', 'utf8'))
  await db.exec(`
    ALTER TABLE public.organizations ADD COLUMN IF NOT EXISTS slug text;
    CREATE TABLE public.conversations (id uuid PRIMARY KEY, organization_id uuid NOT NULL REFERENCES public.organizations(id), status text NOT NULL DEFAULT 'open');
    CREATE TABLE public.leads (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, conversation_id uuid NOT NULL UNIQUE);
    INSERT INTO organizations (id, name) VALUES ('${ORG}', 'A');
    INSERT INTO conversations (id, organization_id) VALUES ('${CONV}', '${ORG}');
  `)
  await db.exec(readFileSync('supabase/migrations/014_notifications.sql', 'utf8'))
  await db.exec(readFileSync('supabase/migrations/021_unattended_notices.sql', 'utf8'))
})
after(async () => { await db.close() })

describe('migración 021 (PostgreSQL real)', () => {
  it('es segura de repetir y deja los valores por defecto del negocio', async () => {
    await db.exec(readFileSync('supabase/migrations/021_unattended_notices.sql', 'utf8'))
    const r = await db.query<{ after_hours_reply_enabled: boolean; after_hours_reply: string | null }>(`SELECT after_hours_reply_enabled, after_hours_reply FROM organizations`)
    assert.equal(r.rows[0].after_hours_reply_enabled, true)
    assert.equal(r.rows[0].after_hours_reply, null)
  })

  it('el aviso al cliente se reclama UNA sola vez por conversación', async () => {
    const claim = () => db.query(`UPDATE conversations SET autoreply_at = now() WHERE id = $1 AND organization_id = $2 AND autoreply_at IS NULL RETURNING id`, [CONV, ORG])
    assert.equal((await claim()).rows.length, 1)
    assert.equal((await claim()).rows.length, 0)
  })

  it('el aviso al negocio se reclama como máximo una vez cada 30 minutos', async () => {
    const claim = () => db.query(
      `UPDATE conversations SET unattended_notified_at = now() WHERE id = $1 AND organization_id = $2
         AND (unattended_notified_at IS NULL OR unattended_notified_at < now() - interval '30 minutes') RETURNING id`, [CONV, ORG])
    assert.equal((await claim()).rows.length, 1)
    assert.equal((await claim()).rows.length, 0, 'dentro de la ventana no se repite')
    await db.query(`UPDATE conversations SET unattended_notified_at = now() - interval '31 minutes' WHERE id = $1`, [CONV])
    assert.equal((await claim()).rows.length, 1, 'pasada la ventana vuelve a avisar')
  })

  it('solo acepta motivos conocidos y un texto de aviso de hasta 500 caracteres', async () => {
    await db.query(`UPDATE conversations SET unattended_at = now(), unattended_reason = 'outside_hours' WHERE id = $1`, [CONV])
    await rejects(`UPDATE conversations SET unattended_reason = 'otro' WHERE id = $1`, [CONV])
    await db.query(`UPDATE organizations SET after_hours_reply = $1 WHERE id = $2`, ['x'.repeat(500), ORG])
    await rejects(`UPDATE organizations SET after_hours_reply = $1 WHERE id = $2`, ['x'.repeat(501), ORG])
  })

  it('el historial de avisos acepta el tipo "unattended" y el canal "push", y nada más', async () => {
    await db.query(`INSERT INTO notification_log (organization_id, conversation_id, kind, channel, status, recipients) VALUES ($1, $2, 'unattended', 'push', 'sent', 2)`, [ORG, CONV])
    await rejects(`INSERT INTO notification_log (organization_id, kind, channel, status) VALUES ($1, 'unattended', 'sms', 'sent')`, [ORG])
    await rejects(`INSERT INTO notification_log (organization_id, kind, channel, status) VALUES ($1, 'otro', 'email', 'sent')`, [ORG])
  })

  it('un mismo dispositivo (endpoint) no se registra dos veces y se borra con el negocio', async () => {
    const ins = (ep: string) => db.query(`INSERT INTO push_subscriptions (organization_id, user_id, endpoint, p256dh, auth) VALUES ($1, $2, $3, 'k', 'a')`, [ORG, USER, ep])
    await ins('https://push.example/1')
    await rejects(`INSERT INTO push_subscriptions (organization_id, user_id, endpoint, p256dh, auth) VALUES ($1, $2, 'https://push.example/1', 'k', 'a')`, [ORG, USER])
    await db.exec(`DELETE FROM notification_log; DELETE FROM leads; DELETE FROM conversations;`)
    await db.query(`DELETE FROM organizations WHERE id = $1`, [ORG])
    assert.equal((await db.query(`SELECT 1 FROM push_subscriptions`)).rows.length, 0)
  })

  it('push_subscriptions tiene RLS activa y sin políticas (solo el servidor la usa)', async () => {
    const t = await db.query<{ relrowsecurity: boolean }>(`SELECT relrowsecurity FROM pg_class WHERE relname = 'push_subscriptions'`)
    assert.equal(t.rows[0].relrowsecurity, true)
    const p = await db.query(`SELECT 1 FROM pg_policies WHERE tablename = 'push_subscriptions'`)
    assert.equal(p.rows.length, 0)
  })
})
