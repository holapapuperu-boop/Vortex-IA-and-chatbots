-- 016: WhatsApp con Baileys (servidor aparte) como primer proveedor.
-- Segura de repetir. Solo AGREGA columnas/tablas/índices; no borra datos.
--  * whatsapp_sessions: credenciales y llaves de cada sesión de Baileys (una por negocio). El servidor de Baileys vive en un
--    contenedor con disco efímero (Railway/Render): si la sesión estuviera en archivos, cada redeploy desconectaría a todos los
--    clientes. Estas filas equivalen a la contraseña de la cuenta de WhatsApp del negocio: RLS activa y SIN políticas
--    (solo la clave de servicio las lee o escribe; ni administradores ni clientes desde el navegador). Además el servidor de
--    Baileys las cifra (AES-256-GCM, atadas a negocio + fila) ANTES de guardarlas: aquí solo hay texto cifrado.
--  * channel_connections: estado de la sesión (wa_state) y horario de atención del asistente por WhatsApp.
--    Una sola sesión de Baileys por negocio (route_key = id del negocio).
--  * organizations.whatsapp_provider: qué proveedor usa el negocio hoy. Cambiarlo no toca el motor de IA ni las conversaciones.

CREATE TABLE IF NOT EXISTS public.whatsapp_sessions (
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  -- 'creds' = credenciales; el resto son llaves de Signal ("<categoría>-<id>")
  key             TEXT NOT NULL CHECK (length(key) BETWEEN 1 AND 300),
  value           TEXT NOT NULL,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (organization_id, key)
);

ALTER TABLE public.whatsapp_sessions ENABLE ROW LEVEL SECURITY;
-- Defensa extra: aunque alguien agregara una política por error, los roles del navegador no tienen permiso sobre la tabla.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON public.whatsapp_sessions FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON public.whatsapp_sessions FROM authenticated;
  END IF;
END $$;

ALTER TABLE public.channel_connections
  ADD COLUMN IF NOT EXISTS wa_state TEXT
    CHECK (wa_state IS NULL OR wa_state IN ('connecting', 'qr', 'connected', 'reconnecting', 'disconnected', 'banned', 'replaced', 'qr_expired', 'failed')),
  ADD COLUMN IF NOT EXISTS wa_state_at TIMESTAMPTZ,
  -- Reintentos de reconexión en curso (visibles en el panel) y cuándo toca el próximo
  ADD COLUMN IF NOT EXISTS wa_attempts INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS wa_next_retry_at TIMESTAMPTZ,
  -- Ventana en la que el asistente atiende por WhatsApp (si inicio = fin, atiende las 24 horas; admite cruzar la medianoche)
  ADD COLUMN IF NOT EXISTS active_from TIME NOT NULL DEFAULT '08:00',
  ADD COLUMN IF NOT EXISTS active_until TIME NOT NULL DEFAULT '21:00',
  ADD COLUMN IF NOT EXISTS timezone TEXT NOT NULL DEFAULT 'America/El_Salvador' CHECK (length(timezone) BETWEEN 3 AND 60);

-- Un negocio tiene una sola sesión de Baileys
CREATE UNIQUE INDEX IF NOT EXISTS idx_channel_connections_one_baileys
  ON public.channel_connections(organization_id) WHERE provider = 'baileys';

-- Proveedor vigente del negocio. Se rellena solo al crear la columna: los negocios que ya tenían una línea de Twilio o Meta la conservan.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'organizations' AND column_name = 'whatsapp_provider'
  ) THEN
    ALTER TABLE public.organizations
      ADD COLUMN whatsapp_provider TEXT NOT NULL DEFAULT 'baileys'
      CHECK (whatsapp_provider IN ('baileys', 'twilio', 'meta_official'));
    UPDATE public.organizations o SET whatsapp_provider = 'twilio'
      WHERE EXISTS (SELECT 1 FROM public.channel_connections c WHERE c.organization_id = o.id AND c.provider = 'twilio');
    UPDATE public.organizations o SET whatsapp_provider = 'meta_official'
      WHERE o.whatsapp_provider = 'baileys'
        AND EXISTS (SELECT 1 FROM public.channel_connections c WHERE c.organization_id = o.id AND c.provider = 'meta');
  END IF;
END $$;
