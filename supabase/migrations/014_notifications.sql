-- 014: avisos al negocio cuando un cliente pide hablar con una persona.
-- Segura de repetir. Solo AGREGA columnas/tablas; no borra datos.
--  * conversations.handoff_notified_at / leads.notified_at: marcas para avisar UNA sola vez por evento
--    (se reclaman con un UPDATE ... WHERE ... IS NULL, así dos peticiones a la vez no mandan dos correos).
--  * organizations.notify_leads: interruptor por negocio (por defecto, activado).
--  * notification_log: historial de envíos para que VORTEX vea si algo falla. No guarda correos, solo cuántos destinatarios.

ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS handoff_notified_at TIMESTAMPTZ;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS notified_at TIMESTAMPTZ;
ALTER TABLE public.organizations ADD COLUMN IF NOT EXISTS notify_leads BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS public.notification_log (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  conversation_id UUID REFERENCES public.conversations(id) ON DELETE SET NULL,
  kind            TEXT NOT NULL CHECK (kind IN ('handoff', 'lead_contact', 'test')),
  channel         TEXT NOT NULL DEFAULT 'email' CHECK (channel IN ('email')),
  status          TEXT NOT NULL CHECK (status IN ('sent', 'failed')),
  recipients      INTEGER NOT NULL DEFAULT 0 CHECK (recipients >= 0),
  error           TEXT CHECK (error IS NULL OR length(error) <= 300),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_notification_log_recent ON public.notification_log(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notification_log_org ON public.notification_log(organization_id, created_at DESC);

ALTER TABLE public.notification_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admin lee historial de avisos" ON public.notification_log;
CREATE POLICY "Admin lee historial de avisos" ON public.notification_log FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND platform_role = 'admin'));
-- Escribe solo el servidor (clave de servicio, que omite RLS): no hay política de escritura.
