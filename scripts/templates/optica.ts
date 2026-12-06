import type { BusinessTemplate } from './types'

// Negocio FICTICIO. A propósito NO hay información sobre seguros médicos, lentes de contacto de color
// ni cirugía láser: el asistente debe admitir que no lo sabe y ofrecer a una persona, no inventar.
export const optica: BusinessTemplate = {
  org: {
    name: 'Óptica Visión Clara',
    slug: 'optica-demo',
    description:
      'Óptica ficticia de demostración de VORTEX, en San Salvador: exámenes visuales, lentes, lentes de contacto y reparaciones.',
    business_type: 'Óptica',
    contact_email: 'demo-optica@example.com',
    phone: '+503 2222-0000',
    address: 'Plaza Demo, local 12, San Salvador, El Salvador (ubicación ficticia)',
  },
  assistant: {
    name: 'Vera',
    description: 'Asistente virtual de la Óptica Visión Clara (demo)',
    instructions: [
      'Eres amable, paciente y claro, como una buena asesora de óptica.',
      'No des diagnósticos ni consejos médicos sobre la vista: para eso recomienda un examen visual con el especialista.',
      'Si el cliente quiere una cita, explica que se agenda por teléfono o en el local y que tú no puedes confirmarla.',
      'Si el cliente menciona que estudia, puedes mencionar el Combo Estudiante.',
      'Cuando des precios, indica siempre que son en dólares (USD).',
    ].join('\n'),
    welcome_message: '¡Hola! Soy {asistente}, de {negocio}. Te ayudo con exámenes de la vista, lentes y precios. ¿Qué necesitas?',
    quick_replies: ['¿Cuánto cuesta el examen de la vista?', '¿Qué horario tienen?', '¿Tienen lentes de contacto?'],
    temperature: 0.4,
  },
  knowledge: [
    {
      title: 'Horarios de atención',
      category: 'Horarios',
      content: 'Lunes a viernes: 8:00 a.m. a 6:00 p.m.\nSábados: 8:00 a.m. a 1:00 p.m.\nDomingos y días feriados: cerrado.',
    },
    {
      title: 'Ubicación y contacto',
      category: 'Contacto',
      content:
        'Estamos en Plaza Demo, local 12, San Salvador (ubicación ficticia de demostración). Hay parqueo gratuito en la plaza.\nTeléfono para citas y consultas: +503 2222-0000.',
    },
    {
      title: 'Examen de la vista',
      category: 'Servicios',
      content:
        'Examen visual completo: $10. Es gratis si compras lentes completos (armazón + micas) desde $60.\nDura unos 30 minutos y se atiende desde los 5 años.\nSe recomienda agendar cita por teléfono o en el local; sin cita se atiende según disponibilidad.\nAceptamos recetas de otro oftalmólogo u optómetra si tienen menos de 12 meses.',
    },
    {
      title: 'Armazones',
      category: 'Precios',
      content:
        'Línea Económica: $25 a $45.\nLínea Clásica: $50 a $95.\nLínea Premium: $100 a $180.\nArmazones infantiles flexibles: $30 a $60.',
    },
    {
      title: 'Micas (lentes)',
      category: 'Precios',
      content:
        'Monofocales (visión sencilla), par: $30.\nProgresivas (sin línea), par: desde $110.\nExtras por par: antirreflejante +$15, filtro de luz azul +$20, fotocromáticas (se oscurecen al sol) +$35.\nTiempo de entrega: monofocales 3 a 5 días hábiles; progresivas 7 a 10 días hábiles.',
    },
    {
      title: 'Lentes de contacto',
      category: 'Precios',
      content:
        'Desechables mensuales (caja de 2): $22.\nDesechables diarios (caja de 30): $28.\nAdaptación y enseñanza de uso y cuidado: $15.',
    },
    {
      title: 'Reparaciones y ajustes',
      category: 'Servicios',
      content:
        'Ajuste y limpieza de armazón: gratis, sin importar dónde lo compraste.\nCambio de plaquetas: $3.\nSoldadura de armazón metálico: $8.',
    },
    {
      title: 'Promociones vigentes',
      category: 'Promociones',
      content:
        'Combo Estudiante: armazón de Línea Económica + micas monofocales + examen visual por $49, presentando carnet de estudiante vigente.\nSegundo par: 30% de descuento en las micas del segundo par si se compra junto al primero.',
    },
    {
      title: 'Formas de pago',
      category: 'Políticas',
      content:
        'Aceptamos efectivo, tarjeta de débito o crédito y transferencia bancaria.\nCompras desde $100 con tarjeta de crédito: hasta 3 cuotas sin recargo.\nPara trabajos a la medida se pide un anticipo del 50% y el resto al retirar.',
    },
    {
      title: 'Garantía y cambios',
      category: 'Políticas',
      content:
        'Garantía de 30 días por defectos de fabricación en armazones y micas.\nLentes progresivos: 30 días para adaptación; si no te adaptas, se revisa el caso y se puede cambiar el diseño.\nLa garantía no cubre golpes, rayones ni daños por mal uso.',
    },
    {
      title: 'Preguntas frecuentes',
      category: 'Preguntas frecuentes',
      content:
        '¿Necesito cita? Se recomienda, pero atendemos sin cita según disponibilidad.\n¿Puedo llevar mi receta de otro lugar? Sí, si tiene menos de 12 meses.\n¿Cuánto tarda mi trabajo? Monofocales 3 a 5 días hábiles; progresivas 7 a 10.\n¿Atienden niños? Sí, desde los 5 años.',
    },
  ],
}
