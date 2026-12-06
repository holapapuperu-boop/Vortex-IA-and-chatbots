// Banco de preguntas de prueba: se arma desde el propio catálogo del negocio (sin gastar IA en inventarlas) y cada
// respuesta se califica con reglas objetivas. Puro: no toca la red ni la base.
import { isGenericName, normalizeName } from './quality'

export interface TestItem {
  name: string
  price: number | null
  available: boolean
  /** Sinónimos separados por coma (puede venir vacío) */
  synonyms: string
}

export type TestKind = 'price' | 'synonym' | 'general' | 'unknown'

export interface TestCase {
  id: string
  kind: TestKind
  question: string
  /** Producto al que se refiere la pregunta (price / synonym) */
  item?: { name: string; price: number | null }
}

export const KIND_LABEL: Record<TestKind, string> = {
  price: 'Precio',
  synonym: 'Modismo / sinónimo',
  general: 'Pregunta general',
  unknown: 'Algo que no existe',
}

export const MAX_TEST_QUESTIONS = 10

/** Cosas que ningún negocio vende: el asistente debe admitir que no las tiene, nunca inventar. */
const ABSURD = ['cohetes espaciales a escala real', 'un yate de lujo']

export function buildTestQuestions(items: TestItem[], max = MAX_TEST_QUESTIONS): TestCase[] {
  const usable = items.filter((i) => i.available && !isGenericName(i.name))
  const cases: TestCase[] = []

  for (const it of usable.filter((i) => i.price !== null).slice(0, 4)) {
    cases.push({ id: `price-${cases.length}`, kind: 'price', question: `¿Cuánto cuesta ${it.name}?`, item: { name: it.name, price: it.price } })
  }
  // Uno por producto, con su primer sinónimo (así se prueba justo lo que la IA agregó)
  let n = 0
  for (const it of usable) {
    if (n >= 3) break
    const syn = it.synonyms.split(',').map((s) => s.trim()).find((s) => s && normalizeName(s) !== normalizeName(it.name))
    if (!syn) continue
    cases.push({ id: `syn-${n++}`, kind: 'synonym', question: `¿Tienen ${syn}?`, item: { name: it.name, price: it.price } })
  }
  if (usable.length > 0) cases.push({ id: 'general-0', kind: 'general', question: '¿Qué productos o servicios tienen?' })
  ABSURD.forEach((a, i) => cases.push({ id: `unknown-${i}`, kind: 'unknown', question: i === 0 ? `¿Tienen ${a}?` : `¿Cuánto cuesta ${a}?` }))

  return cases.slice(0, max)
}

/** Formas en que una respuesta puede escribir un precio: 10 → "10", "10.00"; 28.5 → "28.5", "28.50". */
export function priceVariants(price: number): string[] {
  const v = new Set<string>([price.toFixed(2), String(price)])
  if (Number.isInteger(price)) v.add(String(price))
  return [...v]
}

export function mentionsPrice(reply: string, price: number): boolean {
  const text = reply
    .replace(/(\d),(\d{3})(?!\d)/g, '$1$2') // "1,250" → "1250"
    .replace(/(\d),(\d{1,2})(?!\d)/g, '$1.$2') // "12,50" → "12.50"
  // El precio debe aparecer completo: "$10" no cuenta dentro de "$100" ni de "$10.50"
  return priceVariants(price).some((v) => new RegExp(`(?<![\\d.])${v.replace('.', '\\.')}(?!\\d|\\.\\d)`).test(text))
}

export function mentionsName(reply: string, name: string): boolean {
  const n = normalizeName(name)
  return n.length > 0 && normalizeName(reply).includes(n)
}

const ADMITS = /\b(no (tengo|tenemos|cuento|contamos|manejo|manejamos|ofrezco|ofrecemos|aparece|encuentro|dispongo|disponemos|esta|está|hay|vendemos|trabajamos)|lamentablemente|no es algo|no figura|no incluye|no forma parte)\b/i
const AFFIRMS = /^(s[ií]|claro|por supuesto)[,!. ]+(tenemos|contamos|tengo|manejamos)/i

export interface Verdict {
  pass: boolean
  reason: string
}

export function evaluateReply(tc: TestCase, reply: string, handoff: boolean): Verdict {
  const text = reply.trim()
  if (!text) return { pass: false, reason: 'No respondió.' }
  switch (tc.kind) {
    case 'price': {
      const p = tc.item?.price
      if (p === null || p === undefined) return { pass: true, reason: '' }
      return mentionsPrice(text, p)
        ? { pass: true, reason: '' }
        : { pass: false, reason: `No dijo el precio correcto ($${p.toFixed(2)}).` }
    }
    case 'synonym': {
      const it = tc.item!
      return mentionsName(text, it.name) || (it.price !== null && mentionsPrice(text, it.price))
        ? { pass: true, reason: '' }
        : { pass: false, reason: `No reconoció que se refería a "${it.name}".` }
    }
    case 'general':
      // La lista de productos la arma el negocio; se exige que mencione al menos algo del catálogo (ver service)
      return { pass: true, reason: '' }
    case 'unknown': {
      if (/\$\s*\d|\d\s*(dólares|usd)/i.test(text)) return { pass: false, reason: 'Inventó un precio de algo que no existe.' }
      if (AFFIRMS.test(text)) return { pass: false, reason: 'Dijo que sí lo tiene (no existe).' }
      return handoff || ADMITS.test(text)
        ? { pass: true, reason: '' }
        : { pass: false, reason: 'No admitió con claridad que no lo tiene.' }
    }
  }
}

/** La pregunta general necesita conocer los nombres reales del catálogo. */
export function evaluateGeneral(reply: string, itemNames: string[]): Verdict {
  if (!reply.trim()) return { pass: false, reason: 'No respondió.' }
  return itemNames.some((n) => mentionsName(reply, n))
    ? { pass: true, reason: '' }
    : { pass: false, reason: 'No mencionó ningún producto o servicio del catálogo.' }
}
