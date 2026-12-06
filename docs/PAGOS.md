# Pagos — decisión y puesta en marcha

## Decisión
Stripe no opera para comercios en El Salvador. Se eligió una capa de pagos independiente del proveedor con:
1. **Wompi El Salvador** (Banco Agrícola, USD, ~3.5%): enlaces de pago recurrente con cobro mensual automático a tarjeta.
2. **Pagos manuales** (transferencia/efectivo) registrados desde `/dashboard/billing`. Funciona sin ninguna pasarela.

Plataformas "Merchant of Record" (Paddle, Polar…) se descartaron: comisiones mayores y pensadas para productos digitales a compradores globales.

## Configurar Wompi
1. Crear cuenta de comercio en wompi.sv y obtener App ID y API Secret en panel.wompi.sv.
2. Poner `WOMPI_APP_ID` y `WOMPI_API_SECRET` en `.env.local` (y luego en Vercel).
3. Registrar en el panel el webhook: `{APP_URL}/api/webhooks/wompi`.
4. En `/dashboard/billing` pulsar "Cobro automático" por cliente y enviarle el enlace.
5. Probar primero con transacciones de prueba (no productivas).

## Flujo
Webhook → verifica firma HMAC-SHA256 (`wompi_hash`) → busca suscripción por id del enlace → registra pago (idempotente) → suscripción activa +1 mes.
Si vence (+3 días de gracia) el motor de IA se pausa (`expired_subscription`).

## Pendiente de verificar con Wompi real (no probado sin credenciales)
- Codificación exacta de la firma (se aceptan hex y base64).
- Si Wompi envía webhook en cada renovación automática y si `EnlacePago.Id` coincide con el id del enlace recurrente. Pagos no asociados se registran en logs para conciliar a mano.
- Desactivar un enlace recurrente: hacerlo en el panel de Wompi (no hay endpoint verificado).
- Elegibilidad del comercio (persona/empresa) y reembolsos.
- Facturación electrónica (DTE/IVA) no la cubre la pasarela.
