// Verifica los datos de contacto que el modelo copió al marcador de transferencia (puro, sin red ni base).
// El modelo no es una fuente confiable: un dato solo se acepta si tiene formato válido Y el cliente
// lo escribió él mismo en esta conversación.
import type { HandoffContact } from '../ai/prompt'
import { PHONE_PATTERN } from './schema'

const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
const digits = (s: string) => s.replace(/\D/g, '')
const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export interface VerifiedContact {
  name: string | null
  phone: string | null
  email: string | null
}

export function verifyContact(contact: HandoffContact, customerMessages: string[]): VerifiedContact {
  const all = customerMessages.join('\n')
  const allDigits = digits(all)
  const allFolded = fold(all)

  const phone = contact.phone?.trim()
  const okPhone =
    phone && PHONE_PATTERN.test(phone) && digits(phone).length >= 7 && allDigits.includes(digits(phone)) ? phone : null

  const email = contact.email?.trim()
  const okEmail =
    email && email.length <= 200 && EMAIL_PATTERN.test(email) && allFolded.includes(fold(email)) ? email : null

  const name = contact.name?.trim().slice(0, 120)
  // el nombre debe aparecer tal cual en lo que escribió el cliente (evita nombres inventados)
  const okName = name && allFolded.includes(fold(name)) ? name : null

  return { name: okName, phone: okPhone, email: okEmail }
}
