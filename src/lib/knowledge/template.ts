// Plantilla de Excel para que cada negocio llene su catálogo con los datos que el asistente necesita.
// La hoja "Catálogo" va VACÍA (solo encabezados): si el negocio olvida borrar ejemplos, no se cuelan como productos reales.
// Los ejemplos viven en la hoja "Instrucciones", que el importador no lee (solo lee la primera hoja).
import ExcelJS from 'exceljs'
import { normalizeIndustry } from './enrich'

export interface TemplateExample {
  name: string
  description: string
  category: string
  price: number
}

export interface TemplateKind {
  id: string
  label: string
  /** Palabras (sin tildes) que, si aparecen en el rubro del negocio, eligen esta plantilla */
  keywords: string[]
  examples: TemplateExample[]
}

// Son DATOS de ejemplo, no lógica: agregar un rubro = agregar un objeto aquí.
export const TEMPLATE_KINDS: TemplateKind[] = [
  {
    id: 'optica', label: 'Óptica', keywords: ['optica', 'lentes', 'optometr'],
    examples: [
      { name: 'Examen de la vista', description: 'Evaluación visual completa con optometrista, incluye receta si la necesitas.', category: 'Servicios', price: 10 },
      { name: 'Armazón de acetato clásico', description: 'Armazón liviano de acetato para uso diario, disponible en negro y carey.', category: 'Armazones', price: 35 },
      { name: 'Lentes de contacto mensuales', description: 'Caja de 6 lentes blandos de reemplazo mensual.', category: 'Lentes de contacto', price: 28.5 },
    ],
  },
  {
    id: 'veterinaria', label: 'Veterinaria', keywords: ['veterinar', 'mascota'],
    examples: [
      { name: 'Consulta general', description: 'Revisión completa de la mascota por un médico veterinario.', category: 'Consultas', price: 15 },
      { name: 'Vacuna antirrábica', description: 'Dosis anual para perros y gatos, incluye carné de vacunación.', category: 'Vacunas', price: 12 },
      { name: 'Baño y corte de pelo', description: 'Baño con shampoo medicado y corte según la raza.', category: 'Estética', price: 20 },
    ],
  },
  {
    id: 'restaurante', label: 'Restaurante / comida', keywords: ['restaurante', 'comida', 'pupuser', 'cafeter', 'pizzer', 'panader'],
    examples: [
      { name: 'Pupusa revuelta', description: 'Pupusa de maíz rellena de chicharrón, frijol y queso, con curtido y salsa.', category: 'Pupusas', price: 1.25 },
      { name: 'Combo familiar', description: 'Ocho pupusas surtidas, dos litros de refresco y curtido para compartir.', category: 'Combos', price: 12 },
      { name: 'Horchata', description: 'Vaso grande de horchata natural.', category: 'Bebidas', price: 1.5 },
    ],
  },
  {
    id: 'belleza', label: 'Salón / barbería / spa', keywords: ['salon', 'barber', 'peluquer', 'belleza', 'spa', 'estetica'],
    examples: [
      { name: 'Corte de cabello caballero', description: 'Corte con máquina y tijera, incluye lavado y peinado.', category: 'Cortes', price: 6 },
      { name: 'Tinte completo', description: 'Aplicación de tinte en todo el cabello; el precio no incluye el producto.', category: 'Color', price: 25 },
      { name: 'Manicure con esmalte', description: 'Limpieza, forma de uñas y esmalte tradicional.', category: 'Uñas', price: 8 },
    ],
  },
  {
    id: 'salud', label: 'Clínica / consultorio', keywords: ['clinica', 'consultorio', 'dental', 'odont', 'medic', 'laboratorio'],
    examples: [
      { name: 'Limpieza dental', description: 'Limpieza con ultrasonido y pulido, dura unos 40 minutos.', category: 'Odontología', price: 30 },
      { name: 'Consulta de medicina general', description: 'Consulta con médico general, incluye receta si se requiere.', category: 'Consultas', price: 20 },
      { name: 'Hemograma completo', description: 'Examen de sangre; el resultado se entrega en 24 horas.', category: 'Laboratorio', price: 8 },
    ],
  },
  {
    id: 'general', label: 'Tienda / otro negocio', keywords: [],
    examples: [
      { name: 'Camisa polo azul talla M', description: 'Camisa polo de algodón, color azul marino, talla mediana.', category: 'Ropa', price: 14.99 },
      { name: 'Instalación de aire acondicionado', description: 'Instalación estándar de un equipo split de hasta 12,000 BTU.', category: 'Servicios', price: 60 },
      { name: 'Clases de inglés (mensualidad)', description: 'Clases grupales de inglés, dos veces por semana, nivel básico.', category: 'Cursos', price: 35 },
    ],
  },
]

export function pickTemplateKind(businessType: string | null | undefined): TemplateKind {
  const key = normalizeIndustry(businessType ?? '')
  if (key) {
    const found = TEMPLATE_KINDS.find((k) => k.keywords.some((w) => key.includes(w)))
    if (found) return found
  }
  return TEMPLATE_KINDS[TEMPLATE_KINDS.length - 1]
}

export const TEMPLATE_HEADERS = ['Nombre', 'Descripción', 'Categoría', 'Precio', 'Disponible', 'Código', 'Foto'] as const

const GUIDE: [string, string][] = [
  ['Nombre', 'OBLIGATORIO. Cómo le dice un cliente: claro y específico. Mal: "Servicio 1". Bien: "Limpieza dental".'],
  ['Descripción', 'Qué es, qué incluye y para quién. Una o dos frases. Es lo que más mejora las respuestas del asistente.'],
  ['Categoría', 'Grupo al que pertenece (Servicios, Bebidas, Armazones…). Ayuda al asistente a responder "¿qué servicios tienen?".'],
  ['Precio', 'Solo el número en dólares (12.50). Si el precio varía o se cotiza, déjalo vacío: el asistente dirá "consultar precio".'],
  ['Disponible', 'Sí o No. Si lo dejas vacío se toma como disponible.'],
  ['Código', 'Opcional. Un código único por producto; sirve para actualizar el catálogo después sin duplicar.'],
  ['Foto', 'Opcional. Enlace que empiece con https://'],
]

export async function buildCatalogTemplate(kind: TemplateKind): Promise<Buffer> {
  const wb = new ExcelJS.Workbook()
  wb.creator = 'VORTEX'

  // Hoja 1: la que se importa. Solo encabezados.
  const sheet = wb.addWorksheet('Catálogo')
  sheet.columns = TEMPLATE_HEADERS.map((h, i) => ({ header: h, key: h, width: [34, 60, 20, 12, 12, 14, 34][i] }))
  const head = sheet.getRow(1)
  head.font = { bold: true, color: { argb: 'FFFFFFFF' } }
  head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4F46E5' } }
  sheet.views = [{ state: 'frozen', ySplit: 1 }]
  sheet.getColumn(4).numFmt = '0.00'
  sheet.getCell('A1').note = 'Obligatorio. Un nombre claro, como lo pediría un cliente.'
  sheet.getCell('B1').note = 'Qué es, qué incluye y para quién. Mientras más claro, mejores respuestas.'
  for (let r = 2; r <= 500; r++) {
    sheet.getCell(`E${r}`).dataValidation = { type: 'list', allowBlank: true, formulae: ['"Sí,No"'] }
  }

  // Hoja 2: guía y ejemplos (no se importa)
  const help = wb.addWorksheet('Instrucciones')
  help.getColumn(1).width = 30
  help.getColumn(2).width = 100
  help.addRow(['Cómo llenar el catálogo']).font = { bold: true, size: 14 }
  help.addRow(['Llena la hoja "Catálogo" (la primera): una fila por producto o servicio. Esta hoja es solo la guía y no se importa.'])
  help.addRow([])
  for (const [col, text] of GUIDE) {
    const r = help.addRow([col, text])
    r.getCell(1).font = { bold: true }
    r.getCell(2).alignment = { wrapText: true, vertical: 'top' }
  }
  help.addRow([])
  help.addRow([`Ejemplos para: ${kind.label}`]).font = { bold: true }
  const exHead = help.addRow(['Nombre', 'Descripción · Categoría · Precio'])
  exHead.font = { bold: true }
  for (const ex of kind.examples) {
    const r = help.addRow([ex.name, `${ex.description} · ${ex.category} · $${ex.price.toFixed(2)}`])
    r.getCell(2).alignment = { wrapText: true, vertical: 'top' }
  }
  help.addRow([])
  help.addRow(['Consejo', 'Si no sabes qué escribir en la descripción, déjala vacía: VORTEX puede sugerir una con IA y tú la apruebas. Pero los nombres genéricos ("Producto 1") sí deben corregirse.'])

  return Buffer.from(await wb.xlsx.writeBuffer())
}
