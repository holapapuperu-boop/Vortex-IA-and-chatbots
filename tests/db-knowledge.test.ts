// Prueba la migración 010 contra un PostgreSQL real (PGlite, en memoria): búsqueda en español,
// aislamiento entre negocios y restricciones. No toca ninguna base real.
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { unaccent } from '@electric-sql/pglite/contrib/unaccent'

const ORG_A = '11111111-1111-1111-1111-111111111111'
const ORG_B = '22222222-2222-2222-2222-222222222222'
const ASST_A = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
const ASST_A2 = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2'
const ASST_B = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'

let db: PGlite

async function rejects(sql: string, params: unknown[] = []) {
  await assert.rejects(() => db.query(sql, params))
}

before(async () => {
  db = new PGlite({ extensions: { unaccent } })
  await db.exec(readFileSync('tests/fixtures/db-stub.sql', 'utf8'))
  await db.exec(readFileSync('supabase/migrations/010_advanced_knowledge.sql', 'utf8'))
  await db.exec(`
    INSERT INTO organizations (id, name) VALUES ('${ORG_A}', 'A'), ('${ORG_B}', 'B');
    INSERT INTO assistants (id, organization_id) VALUES ('${ASST_A}', '${ORG_A}'), ('${ASST_A2}', '${ORG_A}'), ('${ASST_B}', '${ORG_B}');
    INSERT INTO catalog_items (organization_id, sku, name, description, category, price) VALUES
      ('${ORG_A}', 'AR-1', 'Armazón clásico', 'Armazón de acetato para uso diario', 'Armazones', 35),
      ('${ORG_A}', 'LC-9', 'Lentes de contacto mensuales', 'Caja de 6 lentes', 'Contacto', 28.5),
      ('${ORG_B}', 'AR-1', 'Armazón de otro negocio', 'No debe aparecer en A', 'Armazones', 99);
    INSERT INTO catalog_items (organization_id, assistant_id, name, price) VALUES ('${ORG_A}', '${ASST_A2}', 'Producto solo del segundo asistente', 5);
    INSERT INTO knowledge_documents (id, organization_id, title, source_type, status) VALUES
      ('d0000000-0000-0000-0000-00000000000a', '${ORG_A}', 'Garantías', 'file', 'ready'),
      ('d0000000-0000-0000-0000-00000000000b', '${ORG_B}', 'Garantías B', 'file', 'ready'),
      ('d0000000-0000-0000-0000-00000000000c', '${ORG_A}', 'Borrador sin listo', 'file', 'processing');
    INSERT INTO knowledge_chunks (document_id, organization_id, chunk_index, content) VALUES
      ('d0000000-0000-0000-0000-00000000000a', '${ORG_A}', 0, 'La garantía cubre defectos de fabricación durante 30 días.'),
      ('d0000000-0000-0000-0000-00000000000a', '${ORG_A}', 1, 'El examen de la vista cuesta diez dólares.'),
      ('d0000000-0000-0000-0000-00000000000b', '${ORG_B}', 0, 'La garantía de B es de un año.'),
      ('d0000000-0000-0000-0000-00000000000c', '${ORG_A}', 0, 'garantía en un documento que aún se procesa');
  `)
})

after(async () => {
  await db.close()
})

describe('migración 010 (PostgreSQL real)', () => {
  it('encuentra productos con una pregunta natural, ignorando tildes y mayúsculas', async () => {
    const r = await db.query<{ name: string }>(
      `SELECT name FROM search_catalog_items($1, $2, $3)`, [ORG_A, ASST_A, 'CUÁNTO cuestan los LENTES DE CONTACTO?']
    )
    assert.equal(r.rows[0].name, 'Lentes de contacto mensuales')
  })

  it('encuentra sin tilde lo que está con tilde (y al revés)', async () => {
    const r = await db.query(`SELECT name FROM search_catalog_items($1, $2, $3)`, [ORG_A, ASST_A, 'armazon'])
    assert.equal(r.rows.length, 1)
    assert.equal((r.rows[0] as { name: string }).name, 'Armazón clásico')
  })

  it('un negocio nunca ve productos ni trozos de otro', async () => {
    const items = await db.query<{ name: string }>(`SELECT name FROM search_catalog_items($1, $2, $3)`, [ORG_A, ASST_A, 'armazón'])
    assert.ok(items.rows.every((x) => !x.name.includes('otro negocio')))
    const chunks = await db.query<{ content: string }>(`SELECT content FROM search_knowledge_chunks($1, $2, $3)`, [ORG_A, ASST_A, 'garantía'])
    assert.ok(chunks.rows.length > 0 && chunks.rows.every((x) => !x.content.includes('de B')))
  })

  it('un asistente no ve lo exclusivo de otro asistente del mismo negocio, pero sí lo general', async () => {
    const first = await db.query<{ name: string }>(`SELECT name FROM search_catalog_items($1, $2, $3)`, [ORG_A, ASST_A, 'producto segundo asistente armazón'])
    assert.ok(first.rows.every((x) => !x.name.includes('segundo asistente')))
    const second = await db.query<{ name: string }>(`SELECT name FROM search_catalog_items($1, $2, $3)`, [ORG_A, ASST_A2, 'producto segundo asistente armazón'])
    assert.ok(second.rows.some((x) => x.name.includes('segundo asistente')))
    assert.ok(second.rows.some((x) => x.name === 'Armazón clásico'))
  })

  it('solo busca en documentos listos y ordena por relevancia', async () => {
    const r = await db.query<{ content: string }>(`SELECT content FROM search_knowledge_chunks($1, $2, $3)`, [ORG_A, ASST_A, 'cuánto cuesta el examen de la vista'])
    assert.match(r.rows[0].content, /examen de la vista/)
    const g = await db.query<{ content: string }>(`SELECT content FROM search_knowledge_chunks($1, $2, $3)`, [ORG_A, ASST_A, 'garantía'])
    assert.ok(g.rows.every((x) => !x.content.includes('aún se procesa')))
  })

  it('preguntas vacías o solo de palabras comunes no devuelven nada (ni fallan)', async () => {
    for (const q of ['', '   ', 'el de la que', '???']) {
      const r = await db.query(`SELECT * FROM search_catalog_items($1, $2, $3)`, [ORG_A, ASST_A, q])
      assert.equal(r.rows.length, 0, `pregunta: "${q}"`)
    }
  })

  it('respeta el límite pedido', async () => {
    const r = await db.query(`SELECT * FROM search_catalog_items($1, $2, $3, 1)`, [ORG_A, ASST_A, 'armazón lentes contacto'])
    assert.equal(r.rows.length, 1)
  })

  it('rechaza mezclar negocios: asistente o documento de otro negocio', async () => {
    await rejects(`INSERT INTO catalog_items (organization_id, assistant_id, name) VALUES ($1, $2, 'x')`, [ORG_A, ASST_B])
    await rejects(
      `INSERT INTO knowledge_chunks (document_id, organization_id, chunk_index, content) VALUES ('d0000000-0000-0000-0000-00000000000b', $1, 5, 'x')`,
      [ORG_A]
    )
  })

  it('restricciones: precio negativo, nombre vacío, imagen no https, SKU repetido en el mismo negocio', async () => {
    await rejects(`INSERT INTO catalog_items (organization_id, name, price) VALUES ($1, 'x', -1)`, [ORG_A])
    await rejects(`INSERT INTO catalog_items (organization_id, name) VALUES ($1, '   ')`, [ORG_A])
    await rejects(`INSERT INTO catalog_items (organization_id, name, image_url) VALUES ($1, 'x', 'http://sitio.com/a.png')`, [ORG_A])
    await rejects(`INSERT INTO catalog_items (organization_id, sku, name) VALUES ($1, 'AR-1', 'duplicado')`, [ORG_A])
    // el mismo SKU en OTRO negocio sí es válido (ya existe AR-1 en B)
    const ok = await db.query(`SELECT count(*)::int AS n FROM catalog_items WHERE sku = 'AR-1'`)
    assert.equal((ok.rows[0] as { n: number }).n, 2)
  })

  it('importación masiva: crea, actualiza por SKU y archiva lo que no vino (solo con reemplazar)', async () => {
    const ORG_C = '33333333-3333-3333-3333-333333333333'
    await db.query(`INSERT INTO organizations (id, name) VALUES ($1, 'C')`, [ORG_C])
    const first = [
      { sku: 'P-1', name: 'Uno', price: 10, available: true },
      { sku: 'P-2', name: 'Dos', price: 20, available: true },
      { sku: null, name: 'Sin código', price: null, available: true },
    ]
    const r1 = await db.query<{ inserted: number; updated: number; archived: number }>(
      `SELECT * FROM vx_upsert_catalog_items($1, NULL, $2::jsonb)`, [ORG_C, JSON.stringify(first)]
    )
    assert.deepEqual(r1.rows[0], { inserted: 3, updated: 0, archived: 0 })

    // re-importar: P-1 cambia de precio, P-3 es nuevo; sin reemplazar no se archiva nada
    const second = [{ sku: 'P-1', name: 'Uno', price: 11, available: false }, { sku: 'P-3', name: 'Tres', price: 30 }]
    const r2 = await db.query<{ inserted: number; updated: number; archived: number }>(
      `SELECT * FROM vx_upsert_catalog_items($1, NULL, $2::jsonb)`, [ORG_C, JSON.stringify(second)]
    )
    assert.deepEqual(r2.rows[0], { inserted: 1, updated: 1, archived: 0 })
    const p1 = await db.query<{ price: string; available: boolean }>(`SELECT price, available FROM catalog_items WHERE organization_id = $1 AND sku = 'P-1'`, [ORG_C])
    assert.equal(Number(p1.rows[0].price), 11)
    assert.equal(p1.rows[0].available, false)

    // con reemplazar: lo que no vino (P-2 y el sin código) queda archivado y ya no se encuentra
    const r3 = await db.query<{ inserted: number; updated: number; archived: number }>(
      `SELECT * FROM vx_upsert_catalog_items($1, NULL, $2::jsonb, true)`, [ORG_C, JSON.stringify(second)]
    )
    assert.deepEqual(r3.rows[0], { inserted: 0, updated: 2, archived: 2 })
    const found = await db.query(`SELECT * FROM search_catalog_items($1, NULL, 'Dos')`, [ORG_C])
    assert.equal(found.rows.length, 0)
    // otro negocio intacto
    const other = await db.query(`SELECT count(*)::int AS n FROM catalog_items WHERE organization_id = $1 AND status = 'active'`, [ORG_A])
    assert.equal((other.rows[0] as { n: number }).n, 3)
  })

  it('importación masiva: rechaza entradas que no son un arreglo y datos inválidos', async () => {
    await rejects(`SELECT * FROM vx_upsert_catalog_items($1, NULL, '{"a":1}'::jsonb)`, [ORG_A])
    await rejects(`SELECT * FROM vx_upsert_catalog_items($1, NULL, '[{"sku":"Z","name":"x","price":-5}]'::jsonb)`, [ORG_A])
    await rejects(`SELECT * FROM vx_upsert_catalog_items($1, $2, '[{"name":"x"}]'::jsonb)`, [ORG_A, ASST_B])
  })

  it('es segura de repetir (idempotente)', async () => {
    await db.exec(readFileSync('supabase/migrations/010_advanced_knowledge.sql', 'utf8'))
  })

  it('RLS activa en las tres tablas', async () => {
    const r = await db.query<{ relname: string; relrowsecurity: boolean }>(
      `SELECT relname, relrowsecurity FROM pg_class WHERE relname IN ('catalog_items','knowledge_documents','knowledge_chunks')`
    )
    assert.equal(r.rows.length, 3)
    assert.ok(r.rows.every((x) => x.relrowsecurity))
    const p = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM pg_policies WHERE tablename IN ('catalog_items','knowledge_documents','knowledge_chunks')`)
    assert.equal(p.rows[0].n, 6)
  })
})
