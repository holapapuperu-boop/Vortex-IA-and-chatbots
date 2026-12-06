// Calidad de los datos del catálogo. Puro: no toca la base ni la red.
// Un asistente solo puede contestar bien con lo que el negocio escribió; esto mide qué tan completo está cada producto
// y le dice a VORTEX qué arreglar (y si lo puede mejorar la IA o lo debe completar una persona).

export interface QualityInput {
  name: string
  description: string | null
  category: string | null
  price: number | null
}

export type IssueCode = 'generic_name' | 'no_description' | 'short_description' | 'no_category' | 'no_price' | 'duplicate'

export interface QualityIssue {
  code: IssueCode
  label: string
}

export interface ItemQuality {
  /** 0 a 100 */
  score: number
  issues: QualityIssue[]
}

export type QualityLevel = 'good' | 'fair' | 'weak'

export const SHORT_DESCRIPTION = 25
export const WEAK_ITEM_SCORE = 60

const LABELS: Record<IssueCode, string> = {
  generic_name: 'Nombre poco claro',
  no_description: 'Sin descripción',
  short_description: 'Descripción muy corta',
  no_category: 'Sin categoría',
  no_price: 'Sin precio',
  duplicate: 'Nombre repetido',
}

const PENALTY: Record<IssueCode, number> = {
  generic_name: 40,
  no_description: 25,
  short_description: 12,
  no_category: 15,
  no_price: 10,
  duplicate: 10,
}

export const normalizeName = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/** "Servicio 1", "Producto", "Item 3", "Otro": no dicen qué es, ni la IA ni el cliente pueden saberlo. */
export function isGenericName(name: string): boolean {
  const n = normalizeName(name)
  if (n.length < 3) return true
  return /^(servicio|servicios|producto|productos|item|items|articulo|articulos|art|prod|serv|otro|otros|varios|cosa|nuevo|test|prueba)( [a-z]?\d*)?$/.test(n)
}

/** Nombres que aparecen más de una vez (ignorando tildes y mayúsculas). */
export function findDuplicateNames(names: string[]): Set<string> {
  const seen = new Map<string, number>()
  for (const n of names) {
    const k = normalizeName(n)
    if (k) seen.set(k, (seen.get(k) ?? 0) + 1)
  }
  return new Set([...seen].filter(([, c]) => c > 1).map(([k]) => k))
}

export function scoreItem(item: QualityInput, duplicates?: Set<string>): ItemQuality {
  const codes: IssueCode[] = []
  if (isGenericName(item.name)) codes.push('generic_name')
  const desc = item.description?.trim() ?? ''
  if (!desc) codes.push('no_description')
  else if (desc.length < SHORT_DESCRIPTION) codes.push('short_description')
  if (!item.category?.trim()) codes.push('no_category')
  if (item.price === null) codes.push('no_price')
  if (duplicates?.has(normalizeName(item.name))) codes.push('duplicate')

  const score = Math.max(0, 100 - codes.reduce((sum, c) => sum + PENALTY[c], 0))
  return { score, issues: codes.map((code) => ({ code, label: LABELS[code] })) }
}

/**
 * ¿Vale la pena pedirle a la IA que mejore este producto? Si el nombre no dice qué es, no hay de dónde sacar
 * sinónimos ni descripción sin inventar: eso lo debe completar una persona.
 */
export function canEnrich(item: QualityInput): boolean {
  return !isGenericName(item.name)
}

export interface CatalogQuality {
  total: number
  /** Promedio 0-100 (0 si no hay productos) */
  score: number
  level: QualityLevel
  /** Productos con al menos un problema */
  withIssues: number
  /** Productos por debajo de WEAK_ITEM_SCORE */
  weak: number
}

export function levelFor(score: number): QualityLevel {
  return score >= 80 ? 'good' : score >= 55 ? 'fair' : 'weak'
}

export const LEVEL_LABEL: Record<QualityLevel, string> = { good: 'Buena', fair: 'Mejorable', weak: 'Floja' }

export function summarizeCatalog(items: QualityInput[]): CatalogQuality {
  if (items.length === 0) return { total: 0, score: 0, level: 'weak', withIssues: 0, weak: 0 }
  const dups = findDuplicateNames(items.map((i) => i.name))
  let sum = 0, withIssues = 0, weak = 0
  for (const it of items) {
    const q = scoreItem(it, dups)
    sum += q.score
    if (q.issues.length > 0) withIssues++
    if (q.score < WEAK_ITEM_SCORE) weak++
  }
  const score = Math.round(sum / items.length)
  return { total: items.length, score, level: levelFor(score), withIssues, weak }
}
