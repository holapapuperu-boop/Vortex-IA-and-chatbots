// Migración 020 contra PostgreSQL real (PGlite).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, describe, it } from 'node:test'
import { PGlite } from '@electric-sql/pglite'

let db: PGlite
const sql = () => readFileSync('supabase/migrations/020_google_calendar.sql', 'utf8')
before(async () => {
  db = new PGlite()
  await db.exec(`CREATE TABLE public.organizations (id serial PRIMARY KEY); CREATE TABLE public.appointments (id serial PRIMARY KEY); INSERT INTO public.organizations DEFAULT VALUES; INSERT INTO public.appointments DEFAULT VALUES;`)
  await db.exec(sql())
})
after(async () => { await db.close() })

describe('migración 020', () => {
  it('es segura de repetir y no toca datos', async () => {
    await db.exec(sql())
    assert.equal(((await db.query(`SELECT google_calendar_id FROM organizations`)).rows[0] as { google_calendar_id: unknown }).google_calendar_id, null)
  })
  it('acepta un ID razonable y rechaza espacios o textos enormes', async () => {
    await db.query(`UPDATE organizations SET google_calendar_id = 'negocio@gmail.com'`)
    await assert.rejects(() => db.query(`UPDATE organizations SET google_calendar_id = 'a b@c.com'`))
    await assert.rejects(() => db.query(`UPDATE organizations SET google_calendar_id = $1`, ['x'.repeat(250)]))
    await db.query(`UPDATE appointments SET google_event_id = 'ev1', google_sync_error = 'boom'`)
    await assert.rejects(() => db.query(`UPDATE appointments SET google_sync_error = $1`, ['x'.repeat(400)]))
  })
})
