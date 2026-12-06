// Convierte filas de un Excel/CSV (con encabezados en español o inglés) en productos del catálogo.
// Puro: no lee archivos ni toca la base. Devuelve también los errores por fila para mostrarlos al admin.

export const MAX_CATALOG_ROWS = 2000

export interface CatalogItemInput {
  sku: string | null
  name: string
  description: string | null
  category: string | null
  /** null = "consultar precio" */
  price: number | null
  available: boolean
  image_url: string | null
}

export interface CatalogImportIssue {
  /** Número de fila como la ve el usuario en Excel (el encabezado es la 1) */
  row: number
  message: string
}

export interface CatalogImportResult {
  items: CatalogItemInput[]
  errors: CatalogImportIssue[]
  warnings: CatalogImportIssue[]
}

const strip = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

const ALIASES: Record<keyof CatalogItemInput, string[]> = {
  sku: ['sku', 'codigo', 'cod', 'referencia', 'ref', 'code', 'id'],
  name: ['nombre', 'producto', 'articulo', 'servicio', 'titulo', 'name', 'product', 'item'],
  description: ['descripcion', 'detalle', 'detalles', 'description', 'caracteristicas'],
  category: ['categoria', 'tipo', 'linea', 'familia', 'category'],
  price: ['precio', 'precio usd', 'costo', 'valor', 'price', 'pvp'],
  available: ['disponible', 'disponibilidad', 'stock', 'existencia', 'available', 'estado'],
  image_url: ['imagen', 'foto', 'url imagen', 'enlace imagen', 'image', 'image url', 'photo'],
}

export function mapHeaders(headers: string[]): Partial<Record<keyof CatalogItemInput, number>> {
  const map: Partial<Record<keyof CatalogItemInput, number>> = {}
  headers.forEach((h, idx) => {
    const key = strip(h ?? '')
    if (!key) return
    for (const field of Object.keys(ALIASES) as Array<keyof CatalogItemInput>) {
      if (map[field] === undefined && ALIASES[field].includes(key)) map[field] = idx
    }
  })
  return map
}

/** "$1,250.50", "12,50", "1.250,50", 35 → número. Devuelve undefined si no es un precio válido. */
export function parsePrice(value: unknown): number | null | undefined {
  if (value === null || value === undefined) return null
  if (typeof value === 'number') return Number.isFinite(value) && value >= 0 ? Math.round(value * 100) / 100 : undefined
  let s = String(value).trim()
  if (!s || /^(consultar|n\/?a|-|—|a convenir)$/i.test(s)) return null
  s = s.replace(/[^\d.,-]/g, '')
  if (!s || s === '-') return undefined
  const lastDot = s.lastIndexOf('.')
  const lastComma = s.lastIndexOf(',')
  if (lastDot !== -1 && lastComma !== -1) {
    // el separador que aparece al final es el decimal
    s = lastComma > lastDot ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '')
  } else if (lastComma !== -1) {
    // "12,50" decimal; "1,250" miles
    s = /,\d{1,2}$/.test(s) ? s.replace(',', '.') : s.replace(/,/g, '')
  }
  const n = Number(s)
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : undefined
}

export function parseAvailable(value: unknown): boolean {
  if (typeof value === 'boolean') return value
  if (typeof value === 'number') return value > 0
  const s = strip(String(value ?? ''))
  if (!s) return true
  if (/^(no|n|false|0|agotado|sin stock|no disponible|inactivo|descontinuado)$/.test(s)) return false
  return true
}

const text = (v: unknown, max: number): string | null => {
  if (v === null || v === undefined) return null
  const s = String(v).trim()
  return s ? s.slice(0, max) : null
}

/** `rows[0]` es el encabezado. */
export function normalizeCatalogRows(rows: unknown[][]): CatalogImportResult {
  const result: CatalogImportResult = { items: [], errors: [], warnings: [] }
  if (rows.length === 0) {
    result.errors.push({ row: 1, message: 'El archivo está vacío.' })
    return result
  }
  const headerMap = mapHeaders(rows[0].map((c) => String(c ?? '')))
  if (headerMap.name === undefined) {
    result.errors.push({
      row: 1,
      message: 'No encontré la columna del nombre. Usa un encabezado como "Nombre", "Producto" o "Servicio".',
    })
    return result
  }
  if (rows.length - 1 > MAX_CATALOG_ROWS) {
    result.errors.push({ row: 1, message: `El archivo tiene más de ${MAX_CATALOG_ROWS} filas. Divídelo en partes.` })
    return result
  }

  const cell = (row: unknown[], field: keyof CatalogItemInput) =>
    headerMap[field] === undefined ? undefined : row[headerMap[field]!]
  const seenSku = new Map<string, number>()

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i] ?? []
    const rowNumber = i + 1
    if (row.every((c) => c === null || c === undefined || String(c).trim() === '')) continue

    const name = text(cell(row, 'name'), 200)
    if (!name) {
      result.errors.push({ row: rowNumber, message: 'Falta el nombre.' })
      continue
    }
    const price = parsePrice(cell(row, 'price'))
    if (price === undefined) {
      result.errors.push({ row: rowNumber, message: `El precio "${String(cell(row, 'price'))}" no es válido.` })
      continue
    }
    let image = text(cell(row, 'image_url'), 500)
    if (image && !/^https:\/\//i.test(image)) {
      result.warnings.push({ row: rowNumber, message: 'La imagen se ignoró: debe ser un enlace que empiece con https://.' })
      image = null
    }
    const sku = text(cell(row, 'sku'), 80)
    if (sku) {
      const key = sku.toLowerCase()
      const prev = seenSku.get(key)
      if (prev !== undefined) {
        result.warnings.push({ row: rowNumber, message: `El código "${sku}" ya estaba en la fila ${prev}; se usa esta última.` })
        result.items = result.items.filter((it) => it.sku?.toLowerCase() !== key)
      }
      seenSku.set(key, rowNumber)
    }
    result.items.push({
      sku,
      name,
      description: text(cell(row, 'description'), 4000),
      category: text(cell(row, 'category'), 100),
      price,
      available: parseAvailable(cell(row, 'available')),
      image_url: image,
    })
  }
  if (result.items.length === 0 && result.errors.length === 0) {
    result.errors.push({ row: 1, message: 'No encontré productos en el archivo.' })
  }
  return result
}
