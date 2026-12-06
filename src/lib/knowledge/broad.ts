/**
 * ¿La pregunta es general ("¿qué servicios tienen?", "¿qué venden?", "precios")?
 * La búsqueda por palabras no sirve ahí (el catálogo no dice "servicios" en cada fila), así que en ese caso
 * se le da al asistente un resumen del catálogo en vez de solo lo que coincide.
 */
// \b de JavaScript no entiende letras con tilde (é, ó…), por eso se usan límites propios.
const B0 = '(?<![\\p{L}])'
const B1 = '(?![\\p{L}])'
const re = (src: string) => new RegExp(src.replaceAll('<<', B0).replaceAll('>>', B1), 'iu')

const BROAD = [
  re('<<(que|qué|cuales|cuáles)>>.{0,25}<<(servicios?|productos?|ofrecen|ofreces|tienen|tiene|venden|manejan|hacen|trabajan|disponible)'),
  re('<<(cat[aá]logo|men[uú]|lista|listado|portafolio|todo lo que)>>'),
  re('<<(precios|tarifas|costos)>>'),
  re('<<en qu[eé] (me )?(pueden|puedes|podr[ií]an) ayudar>>'),
]

export function isBroadQuestion(question: string): boolean {
  const q = question.trim().slice(0, 300)
  return BROAD.some((re) => re.test(q))
}
