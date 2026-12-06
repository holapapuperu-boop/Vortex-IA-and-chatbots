// Migración 019 contra PostgreSQL real (PGlite).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, describe, it } from 'node:test'
import { PGlite } from '@electric-sql/pglite'

let db: PGlite
const sql = () => readFileSync('supabase/migrations/019_booking.sql', 'utf8')
const ORG = '00000000-0000-0000-0000-0000000000a1'
const CONV = '00000000-0000-0000-0000-0000000000c1'
const book = (o: { conv?: string | null; start: string; end: string; cap?: number; status?: string }) =>
  db.query<{ result: string; appointment_id: string | null }>(
    `SELECT * FROM vx_book_appointment($1, $2, 'Ana', '7777', 'Examen', $3, $4, $5, $6)`,
    [ORG, o.conv ?? null, o.start, o.end, o.cap ?? 1, o.status ?? 'pending'],
  )

before(async () => {
  db = new PGlite()
  await db.exec(`
    CREATE TABLE public.organizations (id uuid PRIMARY KEY, name text);
    CREATE TABLE public.conversations (id uuid PRIMARY KEY);
    CREATE TABLE public.appointments (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, conversation_id uuid,
      customer_name text NOT NULL, customer_contact text, service text, start_at timestamptz NOT NULL, end_at timestamptz,
      status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','cancelled','completed')));
    CREATE TABLE public.notification_log (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), kind text NOT NULL CHECK (kind IN ('handoff','lead_contact','test')));
    INSERT INTO public.organizations VALUES ('${ORG}', 'Óptica Sol');
    INSERT INTO public.conversations VALUES ('${CONV}');`)
  await db.exec(sql())
})
after(async () => { await db.close() })

describe('migración 019', () => {
  it('es segura de repetir', async () => { await db.exec(sql()) })
  it('reserva, bloquea el cruce y respeta la capacidad', async () => {
    const a = await book({ start: '2026-12-02T21:00Z', end: '2026-12-02T21:30Z' })
    assert.equal(a.rows[0].result, 'booked')
    assert.equal((await book({ start: '2026-12-02T21:00Z', end: '2026-12-02T21:30Z' })).rows[0].result, 'full')
    assert.equal((await book({ start: '2026-12-02T21:15Z', end: '2026-12-02T21:45Z' })).rows[0].result, 'full')
    assert.equal((await book({ start: '2026-12-02T21:30Z', end: '2026-12-02T22:00Z' })).rows[0].result, 'booked') // contiguo no cruza
    assert.equal((await book({ start: '2026-12-02T21:00Z', end: '2026-12-02T21:30Z', cap: 2 })).rows[0].result, 'booked')
  })
  it('una cita cancelada libera el horario', async () => {
    const r = await book({ start: '2026-12-03T21:00Z', end: '2026-12-03T21:30Z' })
    await db.query(`UPDATE appointments SET status='cancelled' WHERE id=$1`, [r.rows[0].appointment_id])
    assert.equal((await book({ start: '2026-12-03T21:00Z', end: '2026-12-03T21:30Z' })).rows[0].result, 'booked')
  })
  it('es idempotente por conversación y hora', async () => {
    const a = await book({ conv: CONV, start: '2026-12-04T21:00Z', end: '2026-12-04T21:30Z' })
    const b = await book({ conv: CONV, start: '2026-12-04T21:00Z', end: '2026-12-04T21:30Z' })
    assert.equal(b.rows[0].result, 'duplicate')
    assert.equal(b.rows[0].appointment_id, a.rows[0].appointment_id)
  })
  it('reservas simultáneas no pasan de la capacidad', async () => {
    const rs = await Promise.all(Array.from({ length: 5 }, () => book({ start: '2026-12-05T21:00Z', end: '2026-12-05T21:30Z' })))
    assert.equal(rs.filter((r) => r.rows[0].result === 'booked').length, 1)
  })
  it('rechaza argumentos inválidos y el aviso nuevo', async () => {
    await assert.rejects(() => book({ start: '2026-12-06T21:30Z', end: '2026-12-06T21:00Z' }))
    await assert.rejects(() => book({ start: '2026-12-06T21:00Z', end: '2026-12-06T21:30Z', status: 'cancelled' }))
    await db.query(`INSERT INTO notification_log (kind) VALUES ('appointment')`)
    await assert.rejects(() => db.query(`INSERT INTO notification_log (kind) VALUES ('otro')`))
    await assert.rejects(() => db.query(`UPDATE organizations SET booking_settings='[1]'::jsonb`))
  })
})
