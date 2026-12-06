// Junta las migraciones pendientes en UN solo archivo para pegarlo en Supabase → SQL Editor.
// Uso: node scripts/build-sql-bundle.mjs 013 021   →   supabase/bundles/013-021.sql
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'

const [from, to] = process.argv.slice(2).map((x) => Number(x))
if (!from || !to || from > to) { console.error('Uso: node scripts/build-sql-bundle.mjs 013 021'); process.exit(1) }
const dir = 'supabase/migrations'
const files = readdirSync(dir).filter((f) => /^\d{3}_.*\.sql$/.test(f)).filter((f) => { const n = Number(f.slice(0, 3)); return n >= from && n <= to }).sort()
if (files.length === 0) { console.error('No hay migraciones en ese rango'); process.exit(1) }
const pad = (n) => String(n).padStart(3, '0')
let out = `-- Generado por scripts/build-sql-bundle.mjs — NO editar a mano.\n-- Migraciones incluidas: ${files.join(', ')}\n-- Pégalo completo en Supabase → SQL Editor → Run. Es seguro volver a ejecutarlo.\n`
for (const f of files) out += `\n-- ============================================================\n-- ${f}\n-- ============================================================\n${readFileSync(`${dir}/${f}`, 'utf8').trimEnd()}\n`
mkdirSync('supabase/bundles', { recursive: true })
const target = `supabase/bundles/${pad(from)}-${pad(to)}.sql`
writeFileSync(target, out)
console.log(`${target}: ${files.length} migraciones`)
