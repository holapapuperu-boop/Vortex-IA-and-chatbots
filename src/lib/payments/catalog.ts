/**
 * Catálogo de métodos de cobro — metadatos seguros para el navegador.
 *
 * Decisión (nov-2026): pasarela principal = Wompi El Salvador; "manual" cubre transferencias,
 * efectivo y cualquier pago fuera de línea. Stripe no abre cuentas en El Salvador.
 * Ver docs/PAGOS.md para el análisis completo.
 *
 * Para sumar otra pasarela (n1co, Pagadito, etc.): agrega su id aquí, crea su cliente en
 * src/lib/payments/<proveedor>.ts y un webhook en src/app/api/webhooks/<proveedor>/route.ts
 * que termine llamando a registerPayment() de service.ts.
 */

export const PAYMENT_PROVIDER_IDS = ['wompi_sv', 'manual'] as const
export type PaymentProviderId = (typeof PAYMENT_PROVIDER_IDS)[number]

export const PAYMENT_PROVIDER_LABELS: Record<string, string> = {
  wompi_sv: 'Wompi (tarjeta)',
  manual: 'Manual',
}

export const PAYMENT_METHODS = ['card', 'transfer', 'cash', 'other'] as const
export type PaymentMethod = (typeof PAYMENT_METHODS)[number]

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  card: 'Tarjeta',
  transfer: 'Transferencia',
  cash: 'Efectivo',
  other: 'Otro',
}

export const PAYMENT_STATUS_LABELS: Record<string, string> = {
  pending: 'Pendiente',
  completed: 'Completado',
  failed: 'Fallido',
  refunded: 'Reembolsado',
}
