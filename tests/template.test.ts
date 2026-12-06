import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import ExcelJS from 'exceljs'
import { TEMPLATE_KINDS, buildCatalogTemplate, pickTemplateKind } from '../src/lib/knowledge/template'
import { normalizeCatalogRows } from '../src/lib/knowledge/catalog-import'
import { parseXlsx } from '../src/lib/knowledge/parse-file'
import { isGenericName } from '../src/lib/knowledge/quality'

describe('plantilla de catálogo', () => {
  it('elige el rubro por palabras clave (con tildes y mayúsculas) y cae en "general"', () => {
    assert.equal(pickTemplateKind('Óptica Visión').id, 'optica')
    assert.equal(pickTemplateKind('CLÍNICA veterinaria').id, 'veterinaria')
    assert.equal(pickTemplateKind('Pupusería doña Rosa').id, 'restaurante')
    assert.equal(pickTemplateKind('Barbería').id, 'belleza')
    assert.equal(pickTemplateKind('Ferretería').id, 'general')
    assert.equal(pickTemplateKind(null).id, 'general')
  })
  it('los ejemplos de todos los rubros son buenos (nombres claros, con descripción y categoría)', () => {
    for (const k of TEMPLATE_KINDS) for (const ex of k.examples) {
      assert.equal(isGenericName(ex.name), false, ex.name)
      assert.ok(ex.description.length >= 25 && ex.category && ex.price >= 0, ex.name)
    }
  })
  it('el Excel generado se importa vacío: los ejemplos NO se cuelan como productos', async () => {
    const buf = await buildCatalogTemplate(pickTemplateKind('óptica'))
    const rows = await parseXlsx(buf)
    assert.equal(rows.length, 1) // solo encabezados
    const r = normalizeCatalogRows(rows)
    assert.equal(r.items.length, 0)
    assert.equal(r.errors.some((e) => /No encontré la columna/.test(e.message)), false, 'los encabezados se reconocen')
  })
  it('lo que el negocio escribe en la plantilla se importa bien', async () => {
    const buf = await buildCatalogTemplate(pickTemplateKind('general'))
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(buf as unknown as ArrayBuffer)
    wb.worksheets[0].addRow(['Corte de cabello', 'Corte con lavado incluido', 'Cortes', 6, 'Sí', 'C-1', ''])
    wb.worksheets[0].addRow(['Tinte', '', '', '', 'No', '', ''])
    const out = Buffer.from(await wb.xlsx.writeBuffer())
    const r = normalizeCatalogRows(await parseXlsx(out))
    assert.equal(r.items.length, 2)
    assert.deepEqual(r.items[0], { sku: 'C-1', name: 'Corte de cabello', description: 'Corte con lavado incluido', category: 'Cortes', price: 6, available: true, image_url: null })
    assert.equal(r.items[1].available, false)
    assert.equal(r.items[1].price, null)
  })
  it('trae la hoja de instrucciones con ejemplos del rubro', async () => {
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load((await buildCatalogTemplate(pickTemplateKind('veterinaria'))) as unknown as ArrayBuffer)
    assert.deepEqual(wb.worksheets.map((w) => w.name), ['Catálogo', 'Instrucciones'])
    const text = JSON.stringify(wb.worksheets[1].getSheetValues())
    assert.match(text, /Vacuna antirrábica/)
  })
})
