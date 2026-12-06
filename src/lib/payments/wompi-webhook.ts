import { createHmac, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'

/**
 * Validación del webhook de Wompi El Salvador (docs.wompi.sv/webhook/validar-webhook):
 * HMAC-SHA256 del cuerpo crudo, con el API Secret como llave, comparado con el header `wompi_hash`.
 * La documentación no especifica la codificación (hex o base64), así que se aceptan ambas;
 * las dos derivan del mismo HMAC, por lo que no se debilita la verificación.
 */
export function verifyWompiSignature(rawBody: string, headerValue: string | null, secret: string): boolean {
  if (!headerValue || !secret) return false

  const provided = headerValue.trim().replace(/^sha256=/i, '')
  const mac = createHmac('sha256', secret).update(rawBody, 'utf8').digest()

  return (
    safeEqual(mac.toString('hex'), provided.toLowerCase()) ||
    safeEqual(mac.toString('base64'), provided)
  )
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a)
  const bufB = Buffer.from(b)
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB)
}

const idLike = z.union([z.string(), z.number()]).transform(String)

/** Campos del webhook de transacción exitosa según docs.wompi.sv/webhook/definicion-webhook */
export const WompiWebhookSchema = z
  .object({
    IdTransaccion: idLike,
    FechaTransaccion: z.string().nullish(),
    Monto: z.coerce.number().positive(),
    ResultadoTransaccion: z.string(),
    EsProductiva: z.boolean().nullish(),
    EnlacePago: z
      .object({
        Id: idLike.nullish(),
        IdentificadorEnlaceComercio: z.string().nullish(),
        NombreProducto: z.string().nullish(),
      })
      .nullish(),
    cliente: z
      .object({
        Nombre: z.string().nullish(),
        Email: z.string().nullish(),
      })
      .nullish(),
  })
  .passthrough()

export type WompiWebhookPayload = z.infer<typeof WompiWebhookSchema>

export const WOMPI_APPROVED = 'ExitosaAprobada'

export function parseWompiPaidAt(payload: WompiWebhookPayload, fallback: Date = new Date()): Date {
  if (!payload.FechaTransaccion) return fallback
  const parsed = new Date(payload.FechaTransaccion)
  return Number.isNaN(parsed.getTime()) ? fallback : parsed
}
