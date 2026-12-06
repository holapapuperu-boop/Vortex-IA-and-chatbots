-- Migración 003: soporte de cobros (Wompi El Salvador + pagos manuales)

-- Enlace de pago/suscripción automática generado en la pasarela
ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS payment_link_url TEXT;

-- Detalle de cada pago
ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS method TEXT NOT NULL DEFAULT 'card'
    CHECK (method IN ('card', 'transfer', 'cash', 'other')),
  ADD COLUMN IF NOT EXISTS reference TEXT,
  ADD COLUMN IF NOT EXISTS notes TEXT,
  ADD COLUMN IF NOT EXISTS recorded_by UUID REFERENCES public.profiles(id);

-- Idempotencia: un mismo pago de la pasarela no se registra dos veces (webhooks repetidos)
CREATE UNIQUE INDEX IF NOT EXISTS payments_provider_payment_uidx
  ON public.payments (provider, provider_payment_id)
  WHERE provider_payment_id IS NOT NULL;

-- Búsqueda de la suscripción a partir del id del enlace de la pasarela
CREATE INDEX IF NOT EXISTS idx_subscriptions_provider_sub
  ON public.subscriptions (payment_provider, provider_subscription_id);
