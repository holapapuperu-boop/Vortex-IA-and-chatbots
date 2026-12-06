// Lee archivos subidos (Excel, CSV, PDF con texto) y los convierte en filas o texto.
// Se ejecuta en el servidor. No guarda nada: solo extrae.
import ExcelJS from 'exceljs'
import { extractText, getDocumentProxy } from 'unpdf'

export const MAX_FILE_BYTES = 4 * 1024 * 1024 // Vercel limita el cuerpo de una petición a ~4.5 MB
export const MAX_PDF_PAGES = 100

export class FileParseError extends Error {}

export type FileKind = 'xlsx' | 'csv' | 'pdf'

export function detectFileKind(fileName: string, mime?: string): FileKind | null {
  const ext = fileName.toLowerCase().split('.').pop() ?? ''
  if (ext === 'xlsx') return 'xlsx'
  if (ext === 'csv') return 'csv'
  if (ext === 'pdf' || mime === 'application/pdf') return 'pdf'
  return null
}

/** CSV con comillas, y separador coma, punto y coma o tabulador. */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^﻿/, '')
  const firstLine = text.split(/\r?\n/, 1)[0] ?? ''
  const delim = [';', '\t', ','].map((d) => [d, firstLine.split(d).length] as const).sort((a, b) => b[1] - a[1])[0][0]
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++ }
      else if (c === '"') quoted = false
      else field += c
    } else if (c === '"') quoted = true
    else if (c === delim) { row.push(field); field = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(field); field = ''
      rows.push(row); row = []
    } else field += c
  }
  if (field !== '' || row.length > 0) { row.push(field); rows.push(row) }
  return rows
}

function cellValue(v: ExcelJS.CellValue): unknown {
  if (v === null || v === undefined) return null
  if (typeof v === 'object') {
    if ('result' in v) return (v as { result?: unknown }).result ?? null // fórmula
    if ('richText' in v) return (v as { richText: Array<{ text: string }> }).richText.map((t) => t.text).join('')
    if ('text' in v) return (v as { text: string }).text // enlace
    if (v instanceof Date) return v.toISOString().slice(0, 10)
    return null
  }
  return v
}

export async function parseXlsx(buffer: Buffer | ArrayBuffer): Promise<unknown[][]> {
  const wb = new ExcelJS.Workbook()
  try {
    await wb.xlsx.load(buffer as ArrayBuffer)
  } catch {
    throw new FileParseError('No pude abrir el Excel. Guárdalo como .xlsx e inténtalo de nuevo.')
  }
  const sheet = wb.worksheets[0]
  if (!sheet) throw new FileParseError('El Excel no tiene hojas.')
  const rows: unknown[][] = []
  sheet.eachRow({ includeEmpty: false }, (row) => {
    const values: unknown[] = []
    for (let c = 1; c <= row.cellCount; c++) values.push(cellValue(row.getCell(c).value))
    rows.push(values)
  })
  return rows
}

export async function parsePdfText(buffer: Buffer | Uint8Array): Promise<string> {
  try {
    const pdf = await getDocumentProxy(new Uint8Array(buffer))
    if (pdf.numPages > MAX_PDF_PAGES) {
      throw new FileParseError(`El PDF tiene ${pdf.numPages} páginas; el máximo es ${MAX_PDF_PAGES}.`)
    }
    const { text } = await extractText(pdf, { mergePages: true })
    const out = (Array.isArray(text) ? text.join('\n\n') : text).trim()
    if (!out) {
      throw new FileParseError('El PDF no tiene texto seleccionable (parece escaneado). Por ahora solo leemos PDF con texto.')
    }
    return out
  } catch (err) {
    if (err instanceof FileParseError) throw err
    throw new FileParseError('No pude leer el PDF. Revisa que no esté protegido ni dañado.')
  }
}

export function assertFileSize(bytes: number) {
  if (bytes > MAX_FILE_BYTES) {
    throw new FileParseError(`El archivo pesa más de ${MAX_FILE_BYTES / 1024 / 1024} MB.`)
  }
}
