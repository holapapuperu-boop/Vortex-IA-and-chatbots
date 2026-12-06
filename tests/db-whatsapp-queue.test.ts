// Migraciones 016 y 017 contra PostgreSQL real (PGlite): sesiones aisladas, cola sin duplicados, idempotencia, estados válidos, RLS.
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

const ORG = '11111111-1111-1111-1111-111111111111'
const ORG2 = '22222222-2222-2222-2222-222222222222'
const JID = '50377770000@s.whatsapp.net'
let db: PGlite
const rejects = (sql: string, params: unknown[] = []) => assert.rejects(() => db.query(sql, params))
const mig = (n: string) => readFileSync(`supabase/migrations/${n}`, 'utf8')

before(async () => {
  db = new PGlite()
  await db.exec(readFileSync('tests/fixtures/db-stub.sql', 'utf8'))
  await db.exec(`
    CREATE TABLE public.conversations (id uuid PRIMARY KEY, organization_id uuid NOT NULL REFERENCES public.organizations(id), channel text, external_contact text, updated_at timestamptz DEFAULT now());
    CREATE TABLE public.messages (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), conversation_id uuid NOT NULL REFERENCES public.conversations(id), organization_id uuid NOT NULL, content text);
    INSERT INTO organizations (id, name) VALUES ('${ORG}', 'A'), ('${ORG2}', 'B');
  `)
  await db.exec(mig('015_channels.sql'))
  // Negocio que ya usaba Twilio antes de la 016: debe conservarlo
  await db.query(`INSERT INTO channel_connections (organization_id, provider, route_key) VALUES ($1, 'twilio', '+14155238886')`, [ORG2])
  await db.exec(mig('016_whatsapp_baileys.sql'))
  await db.exec(mig('017_whatsapp_queue.sql'))
})
after(async () => { await db.close() })

describe('migración 016 (sesión y estado)', () => {
  it('es segura de repetir y los negocios con Twilio lo conservan; los demás empiezan con Baileys', async () => {
    await db.exec(mig('016_whatsapp_baileys.sql'))
    const r = await db.query<{ id: string; whatsapp_provider: string }>(`SELECT id, whatsapp_provider FROM organizations ORDER BY id`)
    assert.deepEqual(r.rows.map((x) => x.whatsapp_provider), ['baileys', 'twilio'])
  })
  it('la sesión es única por negocio + fila, y se borra con el negocio', async () => {
    await db.query(`INSERT INTO whatsapp_sessions (organization_id, key, value) VALUES ($1, 'creds', 'v1.cifrado')`, [ORG])
    await rejects(`INSERT INTO whatsapp_sessions (organization_id, key, value) VALUES ($1, 'creds', 'otro')`, [ORG])
    await db.query(`INSERT INTO whatsapp_sessions (organization_id, key, value) VALUES ($1, 'creds', 'v1.otro')`, [ORG2]) // otro negocio, misma fila
    await rejects(`INSERT INTO whatsapp_sessions (organization_id, key, value) VALUES ($1, '', 'x')`, [ORG])
  })
  it('una sola sesión de Baileys por negocio; estado y horario validados', async () => {
    await db.query(`INSERT INTO channel_connections (organization_id, provider, route_key) VALUES ($1::uuid, 'baileys', $1::text)`, [ORG])
    await rejects(`INSERT INTO channel_connections (organization_id, provider, route_key) VALUES ($1, 'baileys', 'otra-linea-123')`, [ORG])
    for (const st of ['connecting', 'qr', 'connected', 'reconnecting', 'disconnected', 'banned', 'replaced', 'qr_expired', 'failed']) {
      await db.query(`UPDATE channel_connections SET wa_state = $2 WHERE organization_id = $1 AND provider = 'baileys'`, [ORG, st])
    }
    await rejects(`UPDATE channel_connections SET wa_state = 'roto' WHERE organization_id = $1 AND provider = 'baileys'`, [ORG])
    const r = await db.query<{ active_from: string; active_until: string; timezone: string; wa_attempts: number }>(`SELECT active_from::text, active_until::text, timezone, wa_attempts FROM channel_connections WHERE organization_id = $1 AND provider = 'baileys'`, [ORG])
    assert.deepEqual(r.rows[0], { active_from: '08:00:00', active_until: '21:00:00', timezone: 'America/El_Salvador', wa_attempts: 0 })
  })
  it('las tablas de la sesión y de la cola tienen RLS y no se pueden leer desde el navegador', async () => {
    for (const t of ['whatsapp_sessions', 'whatsapp_inbox', 'whatsapp_outbox']) {
      const r = await db.query<{ relrowsecurity: boolean }>(`SELECT relrowsecurity FROM pg_class WHERE relname = $1`, [t])
      assert.equal(r.rows[0].relrowsecurity, true, t)
    }
    const pol = await db.query(`SELECT 1 FROM pg_policies WHERE tablename IN ('whatsapp_sessions','whatsapp_inbox','whatsapp_outbox')`)
    assert.equal(pol.rows.length, 0, 'sin políticas: solo la clave de servicio')
  })
})

describe('migración 017 (cola persistente)', () => {
  const inbox = (org: string, id: string, extra = '') => db.query(`INSERT INTO whatsapp_inbox (organization_id, wa_message_id, remote_jid, wa_timestamp ${extra ? ', ' + extra.split('=')[0] : ''}) VALUES ($1, $2, $3, 1700000000 ${extra ? ', ' + extra.split('=')[1] : ''})`, [org, id, JID])
  it('es segura de repetir', async () => { await db.exec(mig('017_whatsapp_queue.sql')) })

  it('el mismo mensaje de WhatsApp no entra dos veces en un negocio (idempotencia), pero otro negocio puede tener el mismo id', async () => {
    await inbox(ORG, 'WA1')
    await rejects(`INSERT INTO whatsapp_inbox (organization_id, wa_message_id, remote_jid, wa_timestamp) VALUES ($1, 'WA1', $2, 1)`, [ORG, JID])
    const r = await db.query(`INSERT INTO whatsapp_inbox (organization_id, wa_message_id, remote_jid, wa_timestamp) VALUES ($1, 'WA1', $2, 1) ON CONFLICT DO NOTHING RETURNING id`, [ORG, JID])
    assert.equal(r.rows.length, 0)
    await inbox(ORG2, 'WA1')
  })

  it('un mensaje nuevo empieza "buffered" y solo pasa a turno una vez (UPDATE condicionado)', async () => {
    await inbox(ORG, 'WA2'); await inbox(ORG, 'WA3')
    const q = (turn: string) => db.query(`UPDATE whatsapp_inbox SET status = 'queued', turn_id = $2 WHERE organization_id = $1 AND wa_message_id = ANY($3) AND status = 'buffered' RETURNING id`, [ORG, turn, ['WA2', 'WA3']])
    assert.equal((await q('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa')).rows.length, 2)
    assert.equal((await q('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb')).rows.length, 0, 'un segundo proceso no se lleva los mismos mensajes')
  })

  it('el reclamo del turno es atómico: solo uno gana, y un candado vencido se puede retomar', async () => {
    const T = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
    const claim = () => db.query(
      `UPDATE whatsapp_inbox SET status = 'processing', locked_until = now() + interval '120 seconds'
       WHERE organization_id = $1 AND turn_id = $2 AND ((status = 'queued' AND next_attempt_at <= now()) OR (status = 'processing' AND locked_until < now())) RETURNING id`, [ORG, T])
    assert.equal((await claim()).rows.length, 2)
    assert.equal((await claim()).rows.length, 0, 'mientras el candado vive, nadie más lo toma')
    await db.query(`UPDATE whatsapp_inbox SET locked_until = now() - interval '1 second' WHERE turn_id = $1`, [T])
    assert.equal((await claim()).rows.length, 2, 'el intento anterior se cayó: se retoma')
    await db.query(`UPDATE whatsapp_inbox SET status = 'done' WHERE turn_id = $1`, [T])
    assert.equal((await claim()).rows.length, 0, 'un turno terminado no se vuelve a atender')
  })

  it('un turno reprogramado no se reclama antes de su hora', async () => {
    await inbox(ORG, 'WA4')
    await db.query(`UPDATE whatsapp_inbox SET status = 'queued', turn_id = 'cccccccc-cccc-cccc-cccc-cccccccccccc', next_attempt_at = now() + interval '5 minutes' WHERE wa_message_id = 'WA4' AND organization_id = $1`, [ORG])
    const r = await db.query(`UPDATE whatsapp_inbox SET status = 'processing' WHERE organization_id = $1 AND turn_id = 'cccccccc-cccc-cccc-cccc-cccccccccccc' AND status = 'queued' AND next_attempt_at <= now() RETURNING id`, [ORG])
    assert.equal(r.rows.length, 0)
  })

  it('valida estados y largos', async () => {
    await rejects(`INSERT INTO whatsapp_inbox (organization_id, wa_message_id, remote_jid, wa_timestamp, status) VALUES ($1, 'X1', $2, 1, 'raro')`, [ORG, JID])
    await rejects(`INSERT INTO whatsapp_inbox (organization_id, wa_message_id, remote_jid, wa_timestamp) VALUES ($1, '', $2, 1)`, [ORG, JID])
    await rejects(`INSERT INTO whatsapp_inbox (organization_id, wa_message_id, remote_jid, wa_timestamp, last_error) VALUES ($1, 'X2', $2, 1, $3)`, [ORG, JID, 'x'.repeat(301)])
  })

  it('la cola de salida es idempotente por negocio + clave', async () => {
    const ins = (org: string, key: string) => db.query(`INSERT INTO whatsapp_outbox (organization_id, idempotency_key, remote_jid, text) VALUES ($1, $2, $3, 'hola')`, [org, key, JID])
    await ins(ORG, 'reply:WA1')
    await rejects(`INSERT INTO whatsapp_outbox (organization_id, idempotency_key, remote_jid, text) VALUES ($1, 'reply:WA1', $2, 'hola')`, [ORG, JID])
    await ins(ORG2, 'reply:WA1')
    await rejects(`INSERT INTO whatsapp_outbox (organization_id, idempotency_key, remote_jid, text, status) VALUES ($1, 'k2', $2, 'hola', 'raro')`, [ORG, JID])
    await rejects(`INSERT INTO whatsapp_outbox (organization_id, idempotency_key, remote_jid, text) VALUES ($1, 'k3', $2, '')`, [ORG, JID])
    await rejects(`INSERT INTO whatsapp_outbox (organization_id, idempotency_key, remote_jid, text) VALUES ($1, 'k4', $2, $3)`, [ORG, JID, 'x'.repeat(4001)])
  })

  it('borrar el negocio borra su sesión, su cola de entrada y su cola de salida', async () => {
    await db.query(`DELETE FROM channel_connections WHERE organization_id = $1`, [ORG2])
    await db.query(`DELETE FROM organizations WHERE id = $1`, [ORG2])
    for (const t of ['whatsapp_sessions', 'whatsapp_inbox', 'whatsapp_outbox']) {
      assert.equal((await db.query(`SELECT 1 FROM ${t} WHERE organization_id = $1`, [ORG2])).rows.length, 0, t)
    }
  })
})
