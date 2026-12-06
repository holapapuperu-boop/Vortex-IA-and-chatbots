-- 021: mensajes que el asistente no pudo atender (fuera de horario, falla de IA, límite del plan) y avisos al negocio.
-- Segura de repetir. Solo AGREGA columnas/tablas; no borra datos.
--  * conversations.unattended_at / unattended_reason: la conversación quedó SIN ATENDER (se muestra como pendiente en el panel).
--  * conversations.autoreply_at: ya se le avisó al cliente (una sola vez por conversación; se reclama con UPDATE ... IS NULL).
--  * conversations.unattended_notified_at: último aviso al negocio (se reclama como máximo una vez cada 30 minutos).
--  * organizations.after_hours_reply_enabled / after_hours_reply: aviso automático al cliente fuera de horario (texto editable).
--  * push_subscriptions: dispositivos que activaron las notificaciones push. Solo el servidor lee y escribe (RLS sin políticas).
--  * notification_log: acepta el aviso 'unattended' y el canal 'push'.

ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS unattended_at TIMESTAMPTZ;
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS unattended_reason TEXT;
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS autoreply_at TIMESTAMPTZ;
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS unattended_notified_at TIMESTAMPTZ;

ALTER TABLE public.conversations DROP CONSTRAINT IF EXISTS conversations_unattended_reason_check;
ALTER TABLE public.conversations ADD CONSTRAINT conversations_unattended_reason_check
  CHECK (unattended_reason IS NULL OR unattended_reason IN ('outside_hours', 'ai_error', 'quota'));

CREATE INDEX IF NOT EXISTS idx_conversations_unattended ON public.conversations(organization_id) WHERE unattended_at IS NOT NULL;

ALTER TABLE public.organizations ADD COLUMN IF NOT EXISTS after_hours_reply_enabled BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE public.organizations ADD COLUMN IF NOT EXISTS after_hours_reply TEXT;
ALTER TABLE public.organizations DROP CONSTRAINT IF EXISTS organizations_after_hours_reply_check;
ALTER TABLE public.organizations ADD CONSTRAINT organizations_after_hours_reply_check
  CHECK (after_hours_reply IS NULL OR length(after_hours_reply) <= 500);

CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id         UUID NOT NULL,
  endpoint        TEXT NOT NULL UNIQUE CHECK (length(endpoint) <= 1000),
  p256dh          TEXT NOT NULL CHECK (length(p256dh) <= 200),
  auth            TEXT NOT NULL CHECK (length(auth) <= 100),
  user_agent      TEXT CHECK (user_agent IS NULL OR length(user_agent) <= 300),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_ok_at      TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_push_subscriptions_org ON public.push_subscriptions(organization_id);
CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user ON public.push_subscriptions(user_id, organization_id);
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
-- Sin políticas a propósito: la llave de cada dispositivo es un secreto; solo la clave de servicio (que omite RLS) la usa.

ALTER TABLE public.notification_log DROP CONSTRAINT IF EXISTS notification_log_kind_check;
ALTER TABLE public.notification_log ADD CONSTRAINT notification_log_kind_check
  CHECK (kind IN ('handoff', 'lead_contact', 'test', 'appointment', 'unattended'));
ALTER TABLE public.notification_log DROP CONSTRAINT IF EXISTS notification_log_channel_check;
ALTER TABLE public.notification_log ADD CONSTRAINT notification_log_channel_check
  CHECK (channel IN ('email', 'push'));
