-- 015: canales de mensajería (WhatsApp por un proveedor intercambiable: Twilio, Meta Cloud API u otro).
-- Segura de repetir. Solo AGREGA columnas/tablas/índices; no borra datos.
--  * channel_connections: qué línea de WhatsApp pertenece a qué negocio y por qué proveedor entra. Cambiar de proveedor = cambiar
--    `provider` (y `route_key`) de la conexión. Aquí NO se guardan claves: van en variables de entorno de Vercel.
--  * conversations.bot_paused: una persona tomó la conversación; el asistente deja de contestar en ella.
--  * messages.external_id: id del mensaje en el proveedor. El índice único evita procesar dos veces un mensaje que el proveedor reintenta.

CREATE TABLE IF NOT EXISTS public.channel_connections (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  -- null = el primer asistente activo del negocio
  assistant_id     UUID REFERENCES public.assistants(id) ON DELETE SET NULL,
  channel          TEXT NOT NULL DEFAULT 'whatsapp' CHECK (channel IN ('whatsapp')),
  -- Sin lista cerrada a propósito: agregar un proveedor nuevo no requiere migración (el código valida contra sus adaptadores)
  provider         TEXT NOT NULL CHECK (provider ~ '^[a-z0-9_]{2,30}$'),
  -- Cómo identifica el proveedor la línea: Twilio = número (+503…), Meta = phone-number-id
  route_key        TEXT NOT NULL CHECK (length(route_key) BETWEEN 5 AND 40),
  -- Número que se muestra en pantalla (opcional)
  display_number   TEXT CHECK (display_number IS NULL OR length(display_number) <= 30),
  status           TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused')),
  last_inbound_at  TIMESTAMPTZ,
  last_error       TEXT CHECK (last_error IS NULL OR length(last_error) <= 300),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- Una línea solo puede pertenecer a UN negocio: así un mensaje nunca llega al negocio equivocado
  UNIQUE (provider, route_key)
);
CREATE INDEX IF NOT EXISTS idx_channel_connections_org ON public.channel_connections(organization_id);

DROP TRIGGER IF EXISTS channel_connections_updated_at ON public.channel_connections;
CREATE TRIGGER channel_connections_updated_at
  BEFORE UPDATE ON public.channel_connections
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.channel_connections ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admin lee conexiones de canales" ON public.channel_connections;
CREATE POLICY "Admin lee conexiones de canales" ON public.channel_connections FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND platform_role = 'admin'));
-- Escribe solo el servidor (clave de servicio, que omite RLS): no hay política de escritura.

ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS bot_paused BOOLEAN NOT NULL DEFAULT false;
-- Buscar "la conversación reciente de este cliente por WhatsApp"
CREATE INDEX IF NOT EXISTS idx_conversations_contact
  ON public.conversations(organization_id, channel, external_contact, updated_at DESC)
  WHERE external_contact IS NOT NULL;

ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS external_id TEXT CHECK (external_id IS NULL OR length(external_id) <= 100);
CREATE UNIQUE INDEX IF NOT EXISTS idx_messages_external_id
  ON public.messages(organization_id, external_id)
  WHERE external_id IS NOT NULL;
