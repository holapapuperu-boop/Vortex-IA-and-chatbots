import type { BusinessTemplate } from './types'

// Negocio FICTICIO. Sin información sobre radiografías, animales exóticos ni hospitalización:
// el asistente debe admitirlo y ofrecer a una persona en lugar de inventar.
export const veterinaria: BusinessTemplate = {
  org: {
    name: 'Clínica Veterinaria Patitas Felices',
    slug: 'veterinaria-demo',
    description:
      'Clínica veterinaria ficticia de demostración de VORTEX, en Santa Tecla: consultas, vacunas, desparasitación, esterilizaciones y estética para perros y gatos.',
    business_type: 'Veterinaria',
    contact_email: 'demo-veterinaria@example.com',
    phone: '+503 2333-0000',
    address: 'Boulevard Demo #45, Santa Tecla, El Salvador (ubicación ficticia)',
  },
  assistant: {
    name: 'Luna',
    description: 'Asistente virtual de la Clínica Veterinaria Patitas Felices (demo)',
    instructions: [
      'Eres cálida y empática: las personas que te escriben se preocupan por su mascota.',
      'Nunca des diagnósticos, dosis ni nombres de medicamentos; para cualquier síntoma recomienda consulta con el veterinario.',
      'Si describen una urgencia (convulsiones, sangrado, dificultad para respirar, intoxicación, golpe fuerte), pídeles que llamen de inmediato al teléfono de emergencias y marca la conversación para atención humana.',
      'Cuando des precios, indica siempre que son en dólares (USD).',
    ].join('\n'),
    welcome_message: '¡Hola! Soy {asistente}, de {negocio}. Cuéntame, ¿en qué puedo ayudarte con tu mascota?',
    quick_replies: ['¿Cuánto cuesta una consulta?', '¿Qué vacunas necesita mi cachorro?', '¿Tienen servicio de baño?'],
    temperature: 0.4,
  },
  knowledge: [
    {
      title: 'Horarios y emergencias',
      category: 'Horarios',
      content:
        'Consulta general: lunes a viernes de 8:00 a.m. a 5:00 p.m. y sábados de 8:00 a.m. a 12:00 m.\nDomingos: cerrado.\nEmergencias las 24 horas, todos los días, solo por teléfono: +503 2333-0001.',
    },
    {
      title: 'Ubicación y contacto',
      category: 'Contacto',
      content:
        'Boulevard Demo #45, Santa Tecla (ubicación ficticia de demostración). Parqueo para clientes frente a la clínica.\nTeléfono y citas: +503 2333-0000.',
    },
    {
      title: 'Consultas',
      category: 'Precios',
      content:
        'Consulta general: $15.\nControl o seguimiento dentro de 15 días: $8.\nSe recomienda cita previa; sin cita se atiende por orden de llegada.\nAtendemos perros y gatos.',
    },
    {
      title: 'Vacunas',
      category: 'Precios',
      content:
        'Vacuna múltiple canina (cachorros y refuerzo anual): $12.\nVacuna antirrábica (perros y gatos): $8.\nVacuna triple felina: $14.\nLos cachorros y gatitos necesitan un esquema de varias dosis; el veterinario define las fechas en la consulta.',
    },
    {
      title: 'Desparasitación',
      category: 'Precios',
      content: 'Desparasitación interna: desde $6 según el peso.\nDesparasitación externa (pulgas y garrapatas): desde $9 según el peso.',
    },
    {
      title: 'Esterilización',
      category: 'Precios',
      content:
        'Gatos macho: $35. Gatas: $45.\nPerros macho: desde $55. Perras: desde $70 (varía según el peso).\nIncluye evaluación previa y control posterior. Se agenda con anticipación.',
    },
    {
      title: 'Baño y estética',
      category: 'Precios',
      content:
        'Baño: $12 (razas pequeñas), $18 (medianas), $25 (grandes).\nCorte de pelo: +$8.\nCorte de uñas: $3.\nDuración aproximada: 1 a 2 horas.',
    },
    {
      title: 'Formas de pago y políticas',
      category: 'Políticas',
      content:
        'Efectivo, tarjeta de débito o crédito y transferencia.\nLas cirugías se confirman con un anticipo del 50%.\nCancelaciones de cita: avisar con al menos 4 horas de anticipación.',
    },
    {
      title: 'Preguntas frecuentes',
      category: 'Preguntas frecuentes',
      content:
        '¿Necesito cita? Se recomienda, pero atendemos por orden de llegada.\n¿Qué llevo a la primera consulta? La cartilla de vacunas si la tiene y, si es posible, una muestra de lo que le preocupa (por ejemplo, fotos).\n¿Atienden urgencias de noche? Sí, solo por teléfono: +503 2333-0001.',
    },
  ],
}
