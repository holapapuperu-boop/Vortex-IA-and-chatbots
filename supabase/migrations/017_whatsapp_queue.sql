-- 017: cola persistente de WhatsApp (Baileys) + almacenamiento de archivos grandes.
-- Segura de repetir. Solo la usan los backends (servidor de Baileys y la app con la clave de servicio): RLS activa y SIN políticas.
--
--  * whatsapp_inbox: un mensaje entrante por fila. El servidor de Baileys lo guarda ANTES de procesarlo, así un reinicio del VPS no
--    pierde nada, y la restricción única (negocio + id de WhatsApp) hace imposible procesar dos veces el mismo mensaje.
--    Estados: buffered (esperando juntar los mensajes seguidos) → queued (turno listo) → processing (la app lo está atendiendo,
--    con candado que vence) → done | failed. La app reclama cada turno con un UPDATE atómico, así que dos procesos nunca lo atienden a la vez
--    y, si uno se cae, el candado vence y otro lo retoma (sin depender de la ejecución en segundo plano de Vercel).
--  * whatsapp_outbox: respuestas por enviar. La clave de idempotencia evita enviar dos veces la misma respuesta aunque la app reintente.
--  * Bucket privado "whatsapp-media": notas de voz e imágenes de más de 2 MB (hasta 10 MB). Sin políticas: solo la clave de servicio.

CREATE TABLE IF NOT EXISTS public.whatsapp_inbox (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  -- Id del mensaje en WhatsApp: junto con el negocio, identifica al mensaje de forma única
  wa_message_id   TEXT NOT NULL CHECK (length(wa_message_id) BETWEEN 1 AND 100),
  remote_jid      TEXT NOT NULL CHECK (length(remote_jid) BETWEEN 5 AND 120),
  phone           TEXT CHECK (phone IS NULL OR length(phone) <= 30),
  push_name       TEXT CHECK (push_name IS NULL OR length(push_name) <= 120),
  wa_timestamp    BIGINT NOT NULL,
  -- [{type:'text', data} | {type:'audio'|'image', mimeType, data(base64, ≤2 MB)} | {type:'audio'|'image', mimeType, storage_path, bytes}]
  items           JSONB NOT NULL DEFAULT '[]'::jsonb,
  status          TEXT NOT NULL DEFAULT 'buffered' CHECK (status IN ('buffered', 'queued', 'processing', 'done', 'failed')),
  turn_id         UUID,
  outside_hours   BOOLEAN NOT NULL DEFAULT false,
  attempts        INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  locked_until    TIMESTAMPTZ,
  last_error      TEXT CHECK (last_error IS NULL OR length(last_error) <= 300),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT whatsapp_inbox_unique_message UNIQUE (organization_id, wa_message_id)
);

CREATE INDEX IF NOT EXISTS idx_whatsapp_inbox_turn ON public.whatsapp_inbox(turn_id) WHERE turn_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_whatsapp_inbox_pending ON public.whatsapp_inbox(status, next_attempt_at) WHERE status IN ('buffered', 'queued', 'processing');
CREATE INDEX IF NOT EXISTS idx_whatsapp_inbox_contact ON public.whatsapp_inbox(organization_id, remote_jid, status);

CREATE TABLE IF NOT EXISTS public.whatsapp_outbox (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) BETWEEN 1 AND 120),
  remote_jid      TEXT NOT NULL CHECK (length(remote_jid) BETWEEN 5 AND 120),
  text            TEXT NOT NULL CHECK (length(text) BETWEEN 1 AND 4000),
  -- sending: ya se llamó al envío; si el servidor se cae en ese punto no se sabe si salió, y NO se reenvía (mejor que duplicar)
  status          TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sending', 'sent', 'failed')),
  attempts        INTEGER NOT NULL DEFAULT 0,
  last_error      TEXT CHECK (last_error IS NULL OR length(last_error) <= 300),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sent_at         TIMESTAMPTZ,
  CONSTRAINT whatsapp_outbox_unique_key UNIQUE (organization_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_whatsapp_outbox_pending ON public.whatsapp_outbox(status, created_at) WHERE status IN ('queued', 'sending');

ALTER TABLE public.whatsapp_inbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_outbox ENABLE ROW LEVEL SECURITY;
-- Defensa extra: aunque alguien agregara una política por error, los roles del navegador no tienen permiso sobre estas tablas.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON public.whatsapp_inbox, public.whatsapp_outbox FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON public.whatsapp_inbox, public.whatsapp_outbox FROM authenticated;
  END IF;
END $$;

-- Bucket privado para archivos grandes (solo existe en Supabase; en una base común se omite)
DO $$
BEGIN
  IF to_regclass('storage.buckets') IS NOT NULL THEN
    BEGIN
      INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
      VALUES ('whatsapp-media', 'whatsapp-media', false, 10485760,
              ARRAY['audio/ogg','audio/mpeg','audio/mp3','audio/mp4','audio/aac','audio/wav','audio/x-wav','audio/flac','image/jpeg','image/png','image/webp','image/heic','image/heif'])
      ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = 10485760;
    EXCEPTION WHEN undefined_column THEN
      INSERT INTO storage.buckets (id, name, public) VALUES ('whatsapp-media', 'whatsapp-media', false)
      ON CONFLICT (id) DO UPDATE SET public = false;
    END;
  END IF;
END $$;
