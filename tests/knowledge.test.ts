import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import ExcelJS from 'exceljs'
import { chunkText, MAX_CHUNK_CHARS } from '../src/lib/knowledge/chunk'
import { normalizeCatalogRows, parseAvailable, parsePrice, MAX_CATALOG_ROWS } from '../src/lib/knowledge/catalog-import'
import { FileParseError, detectFileKind, parseCsv, parsePdfText, parseXlsx } from '../src/lib/knowledge/parse-file'

/** PDF mínimo válido con una línea de texto (sin librerías). */
function tinyPdf(lines: string[]): Buffer {
  const content = 'BT /F1 12 Tf 50 750 Td ' + lines.map((l) => `(${l}) Tj 0 -16 Td`).join(' ') + ' ET'
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]
  let pdf = '%PDF-1.4\n'
  const offsets: number[] = []
  objs.forEach((o, i) => { offsets.push(pdf.length); pdf += `${i + 1} 0 obj\n${o}\nendobj\n` })
  const xref = pdf.length
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`
  return Buffer.from(pdf, 'latin1')
}

describe('chunkText', () => {
  it('texto vacío → sin trozos', () => assert.deepEqual(chunkText('  \n\n '), []))
  it('texto corto → un trozo', () => assert.deepEqual(chunkText('Hola mundo'), ['Hola mundo']))
  it('agrupa párrafos hasta el tamaño máximo y no pierde texto', () => {
    const paras = Array.from({ length: 30 }, (_, i) => `Párrafo ${i} ` + 'palabra '.repeat(20).trim())
    const chunks = chunkText(paras.join('\n\n'), 500)
    assert.ok(chunks.length > 3)
    assert.ok(chunks.every((c) => c.length <= 500))
    assert.equal(chunks.join('\n\n').replace(/\s+/g, ' '), paras.join(' ').replace(/\s+/g, ' '))
  })
  it('un párrafo gigante sin puntos se parte a la fuerza', () => {
    const chunks = chunkText('x'.repeat(5000), 800)
    assert.ok(chunks.every((c) => c.length <= 800))
    assert.equal(chunks.join('').length, 5000)
  })
  it('nunca supera el tope que acepta la base de datos', () => {
    const chunks = chunkText('palabra. '.repeat(3000), 99999)
    assert.ok(chunks.every((c) => c.length <= MAX_CHUNK_CHARS))
  })
})

describe('precios y disponibilidad', () => {
  it('formatos comunes', () => {
    assert.equal(parsePrice('$1,250.50'), 1250.5)
    assert.equal(parsePrice('12,50'), 12.5)
    assert.equal(parsePrice('1.250,50'), 1250.5)
    assert.equal(parsePrice('1,250'), 1250)
    assert.equal(parsePrice(35), 35)
    assert.equal(parsePrice('USD 49'), 49)
  })
  it('vacío o "consultar" → null; inválido o negativo → undefined', () => {
    assert.equal(parsePrice(''), null)
    assert.equal(parsePrice('Consultar'), null)
    assert.equal(parsePrice('abc'), undefined)
    assert.equal(parsePrice(-5), undefined)
  })
  it('disponibilidad', () => {
    assert.equal(parseAvailable(''), true)
    assert.equal(parseAvailable('Sí'), true)
    assert.equal(parseAvailable('Agotado'), false)
    assert.equal(parseAvailable('NO'), false)
    assert.equal(parseAvailable(0), false)
  })
})

describe('normalizeCatalogRows', () => {
  const header = ['Código', 'Producto', 'Descripción', 'Categoría', 'Precio', 'Disponible', 'Foto']
  it('importa filas con encabezados en español y tildes', () => {
    const r = normalizeCatalogRows([
      header,
      ['AR-1', 'Armazón clásico', 'Acetato', 'Armazones', '$35.00', 'Sí', 'https://x.com/a.png'],
      ['LC-9', 'Lentes de contacto', null, 'Contacto', 28.5, 'agotado', null],
    ])
    assert.deepEqual(r.errors, [])
    assert.equal(r.items.length, 2)
    assert.equal(r.items[0].price, 35)
    assert.equal(r.items[1].available, false)
    assert.equal(r.items[0].image_url, 'https://x.com/a.png')
  })
  it('error claro si no hay columna de nombre', () => {
    const r = normalizeCatalogRows([['Foo', 'Bar'], ['a', 'b']])
    assert.equal(r.items.length, 0)
    assert.match(r.errors[0].message, /columna del nombre/)
  })
  it('reporta filas malas con su número y sigue con las buenas', () => {
    const r = normalizeCatalogRows([header, ['', '', '', '', '', '', ''], ['A', '', '', '', '10', '', ''], ['B', 'Bueno', '', '', 'xx', '', ''], ['C', 'Ok', '', '', '5', '', '']])
    assert.equal(r.items.length, 1)
    assert.deepEqual(r.errors.map((e) => e.row), [3, 4])
  })
  it('imagen que no es https se ignora con aviso', () => {
    const r = normalizeCatalogRows([header, ['A', 'X', '', '', '1', '', 'http://inseguro.com/a.png']])
    assert.equal(r.items[0].image_url, null)
    assert.equal(r.warnings.length, 1)
  })
  it('código repetido: gana la última fila y avisa', () => {
    const r = normalizeCatalogRows([header, ['A', 'Uno', '', '', '1', '', ''], ['a', 'Dos', '', '', '2', '', '']])
    assert.equal(r.items.length, 1)
    assert.equal(r.items[0].name, 'Dos')
    assert.equal(r.warnings.length, 1)
  })
  it('rechaza archivos con demasiadas filas', () => {
    const rows = [header, ...Array.from({ length: MAX_CATALOG_ROWS + 1 }, (_, i) => [`S${i}`, `P${i}`, '', '', '1', '', ''])]
    assert.equal(normalizeCatalogRows(rows).items.length, 0)
  })
  it('sin columnas opcionales también funciona', () => {
    const r = normalizeCatalogRows([['Servicio', 'Precio'], ['Examen de la vista', '$10']])
    assert.equal(r.items[0].price, 10)
    assert.equal(r.items[0].available, true)
  })
})

describe('lectura de archivos', () => {
  it('detecta el tipo', () => {
    assert.equal(detectFileKind('Lista.XLSX'), 'xlsx')
    assert.equal(detectFileKind('a.csv'), 'csv')
    assert.equal(detectFileKind('menu.pdf'), 'pdf')
    assert.equal(detectFileKind('virus.exe'), null)
  })
  it('CSV: comillas, saltos de línea dentro de celdas y punto y coma', () => {
    assert.deepEqual(parseCsv('Nombre;Precio\n"Lentes ""pro""; 2";10\n'), [['Nombre', 'Precio'], ['Lentes "pro"; 2', '10']])
    assert.deepEqual(parseCsv('a,b\r\n"x\ny",2\r\n'), [['a', 'b'], ['x\ny', '2']])
  })
  it('Excel real: lee texto, números y fórmulas', async () => {
    const wb = new ExcelJS.Workbook()
    const ws = wb.addWorksheet('Catálogo')
    ws.addRow(['Producto', 'Precio', 'Total'])
    ws.addRow(['Armazón', 35, { formula: 'B2*2', result: 70 }])
    const buf = Buffer.from(await wb.xlsx.writeBuffer())
    const rows = await parseXlsx(buf)
    assert.deepEqual(rows, [['Producto', 'Precio', 'Total'], ['Armazón', 35, 70]])
    const r = normalizeCatalogRows(rows)
    assert.equal(r.items[0].price, 35)
  })
  it('Excel dañado → error entendible', async () => {
    await assert.rejects(() => parseXlsx(Buffer.from('esto no es un excel')), FileParseError)
  })
  it('PDF con texto: extrae el contenido', async () => {
    const text = await parsePdfText(tinyPdf(['Garantia de 30 dias', 'Examen de la vista: 10 dolares']))
    assert.match(text, /Garantia de 30 dias/)
    assert.match(text, /Examen de la vista/)
  })
  it('PDF sin texto o dañado → error entendible', async () => {
    await assert.rejects(() => parsePdfText(tinyPdf([])), FileParseError)
    await assert.rejects(() => parsePdfText(Buffer.from('no soy un pdf')), FileParseError)
  })
})

describe('módulo genérico', () => {
  it('sin vocabulario de un rubro', () => {
    const banned = /lente|mascota|óptic|optic|veterinari|restaurante|salón|salon/i
    for (const f of ['chunk', 'catalog-import', 'parse-file']) {
      assert.equal(banned.test(readFileSync(`src/lib/knowledge/${f}.ts`, 'utf8')), false, `${f}.ts`)
    }
  })
})
