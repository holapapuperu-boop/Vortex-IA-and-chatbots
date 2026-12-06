// Migración 013 contra PostgreSQL real (PGlite): sinónimos en la búsqueda, columna regenerada, reinicio al re-importar.
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { unaccent } from '@electric-sql/pglite/contrib/unaccent'

const ORG = '11111111-1111-1111-1111-111111111111'
const ASST = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
let db: PGlite
const rejects = (sql: string, params: unknown[] = []) => assert.rejects(() => db.query(sql, params))
const names = async (q: string) =>
  (await db.query<{ name: string }>(`SELECT name FROM search_catalog_items($1, $2, $3)`, [ORG, ASST, q])).rows.map((r) => r.name)

before(async () => {
  db = new PGlite({ extensions: { unaccent } })
  await db.exec(readFileSync('tests/fixtures/db-stub.sql', 'utf8'))
  await db.exec(readFileSync('supabase/migrations/010_advanced_knowledge.sql', 'utf8'))
  await db.exec(`
    INSERT INTO organizations (id, name) VALUES ('${ORG}', 'A');
    INSERT INTO assistants (id, organization_id) VALUES ('${ASST}', '${ORG}');
    INSERT INTO catalog_items (organization_id, sku, name, description, category, price)
      VALUES ('${ORG}', 'GS-1', 'Gafas de sol', 'Protección UV', 'Accesorios', 20);
  `)
  // Datos que ya existían antes de la 013 deben sobrevivir a la migración
  await db.exec(readFileSync('supabase/migrations/013_catalog_enrichment.sql', 'utf8'))
})
after(async () => { await db.close() })

describe('migración 013 (PostgreSQL real)', () => {
  it('conserva los productos existentes con valores por defecto', async () => {
    const r = await db.query<{ synonyms: string; review_status: string; enriched_at: string | null }>(`SELECT synonyms, review_status, enriched_at FROM catalog_items`)
    assert.equal(r.rows.length, 1)
    assert.deepEqual(r.rows[0], { synonyms: '', review_status: 'none', enriched_at: null })
  })
  it('antes de los sinónimos, un modismo no encuentra nada; después sí (con tildes y mayúsculas)', async () => {
    assert.deepEqual(await names('tienen anteojos oscuros'), [])
    await db.query(`UPDATE catalog_items SET synonyms = 'anteojos oscuros, lentes de sol, Gafas Ray'`)
    assert.deepEqual(await names('tienen ANTEÓJOS oscuros'), ['Gafas de sol'])
    assert.deepEqual(await names('lentes de sol'), ['Gafas de sol'])
  })
  it('es segura de repetir y no pierde los sinónimos', async () => {
    await db.exec(readFileSync('supabase/migrations/013_catalog_enrichment.sql', 'utf8'))
    assert.deepEqual(await names('anteojos'), ['Gafas de sol'])
  })
  it('restricciones: estado de revisión válido y tamaños máximos', async () => {
    await rejects(`UPDATE catalog_items SET review_status = 'quemado'`)
    await rejects(`UPDATE catalog_items SET synonyms = $1`, ['x'.repeat(1001)])
    await rejects(`UPDATE catalog_items SET suggested_description = $1`, ['x'.repeat(601)])
  })
  it('re-importar con cambios reinicia la mejora; sin cambios la conserva', async () => {
    await db.query(`UPDATE catalog_items SET enriched_at = now(), review_status = 'pending', suggested_description = 'Sugerida'`)
    const same = JSON.stringify([{ sku: 'GS-1', name: 'Gafas de sol', description: 'Protección UV', category: 'Accesorios', price: 25 }])
    await db.query(`SELECT * FROM vx_upsert_catalog_items($1, NULL, $2::jsonb, false)`, [ORG, same])
    let r = await db.query<{ enriched_at: string | null; review_status: string; price: string }>(`SELECT enriched_at, review_status, price FROM catalog_items`)
    assert.notEqual(r.rows[0].enriched_at, null, 'cambiar solo el precio no reinicia')
    assert.equal(r.rows[0].review_status, 'pending')
    assert.equal(Number(r.rows[0].price), 25)

    const changed = JSON.stringify([{ sku: 'GS-1', name: 'Gafas de sol polarizadas', description: 'Protección UV', category: 'Accesorios', price: 25 }])
    const out = await db.query<{ updated: number }>(`SELECT * FROM vx_upsert_catalog_items($1, NULL, $2::jsonb, false)`, [ORG, changed])
    assert.equal(out.rows[0].updated, 1)
    const r2 = await db.query<{ enriched_at: string | null; review_status: string; suggested_description: string | null }>(`SELECT enriched_at, review_status, suggested_description FROM catalog_items`)
    assert.equal(r2.rows[0].enriched_at, null)
    assert.equal(r2.rows[0].review_status, 'none')
    assert.equal(r2.rows[0].suggested_description, null)
  })
  it('importar productos nuevos sigue funcionando (insertados, sin mejora previa)', async () => {
    const out = await db.query<{ inserted: number }>(
      `SELECT * FROM vx_upsert_catalog_items($1, NULL, $2::jsonb, false)`,
      [ORG, JSON.stringify([{ sku: 'N-1', name: 'Estuche rígido', price: 5 }])]
    )
    assert.equal(out.rows[0].inserted, 1)
  })
  it('vocabulario por rubro: único por rubro+término, con RLS y límites', async () => {
    await db.query(`INSERT INTO industry_synonyms (industry, term, synonyms) VALUES ('optica', 'gafas', 'lentes, anteojos')`)
    await rejects(`INSERT INTO industry_synonyms (industry, term, synonyms) VALUES ('optica', 'gafas', 'otra')`)
    await rejects(`INSERT INTO industry_synonyms (industry, term, synonyms) VALUES ('  ', 'x', 'y')`)
    await rejects(`INSERT INTO industry_synonyms (industry, term, synonyms) VALUES ('optica', 'x', $1)`, ['y'.repeat(501)])
    const r = await db.query<{ relrowsecurity: boolean }>(`SELECT relrowsecurity FROM pg_class WHERE relname = 'industry_synonyms'`)
    assert.equal(r.rows[0].relrowsecurity, true)
  })
})
