-- Generado por scripts/build-sql-bundle.mjs — NO editar a mano.
-- Migraciones incluidas: 013_catalog_enrichment.sql, 014_notifications.sql, 015_channels.sql, 016_whatsapp_baileys.sql, 017_whatsapp_queue.sql, 018_assistant_builder.sql, 019_booking.sql, 020_google_calendar.sql, 021_unattended_notices.sql
-- Pégalo completo en Supabase → SQL Editor → Run. Es seguro volver a ejecutarlo.

-- ============================================================
-- 013_catalog_enrichment.sql
-- ============================================================
-- 013: enriquecimiento del catálogo (sinónimos/modismos + descripciones sugeridas) y vocabulario por rubro.
-- Segura de repetir. Solo AGREGA columnas/tablas; no borra datos.
--  * synonyms: palabras alternativas que el cliente podría usar. Las genera la IA y se aplican solas
--    (el cliente final nunca las lee; solo ayudan a buscar). Se incluyen en la búsqueda de texto.
--  * suggested_description + review_status: la IA SUGIERE una descripción; no se publica hasta que un admin la aprueba.
--  * industry_synonyms: vocabulario aprendido por rubro (organizations.business_type), reutilizado en negocios nuevos.

ALTER TABLE public.catalog_items
  ADD COLUMN IF NOT EXISTS synonyms TEXT NOT NULL DEFAULT '' CHECK (length(synonyms) <= 1000),
  ADD COLUMN IF NOT EXISTS suggested_description TEXT CHECK (suggested_description IS NULL OR length(suggested_description) <= 600),
  ADD COLUMN IF NOT EXISTS review_status TEXT NOT NULL DEFAULT 'none' CHECK (review_status IN ('none', 'pending', 'approved', 'rejected')),
  ADD COLUMN IF NOT EXISTS enriched_at TIMESTAMPTZ;

-- La columna de búsqueda ahora también incluye los sinónimos. Una columna generada no se puede editar:
-- se reconstruye una sola vez (si ya los incluye, no se toca).
DO $$
DECLARE v_expr TEXT;
BEGIN
  SELECT pg_get_expr(d.adbin, d.adrelid) INTO v_expr
    FROM pg_attrdef d
    JOIN pg_attribute a ON a.attrelid = d.adrelid AND a.attnum = d.adnum
   WHERE d.adrelid = 'public.catalog_items'::regclass AND a.attname = 'search';

  IF v_expr IS NULL OR v_expr NOT LIKE '%synonyms%' THEN
    ALTER TABLE public.catalog_items DROP COLUMN IF EXISTS search;
    ALTER TABLE public.catalog_items ADD COLUMN search TSVECTOR GENERATED ALWAYS AS (
      to_tsvector('spanish', public.vx_unaccent(
        coalesce(name, '') || ' ' || coalesce(category, '') || ' ' || coalesce(sku, '') || ' ' ||
        coalesce(description, '') || ' ' || coalesce(synonyms, '')
      ))
    ) STORED;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_catalog_items_search ON public.catalog_items USING GIN (search);
CREATE INDEX IF NOT EXISTS idx_catalog_items_review
  ON public.catalog_items(organization_id) WHERE review_status = 'pending' AND status = 'active';
CREATE INDEX IF NOT EXISTS idx_catalog_items_unenriched
  ON public.catalog_items(organization_id) WHERE enriched_at IS NULL AND status = 'active';

-- ============================================================
-- Vocabulario por rubro (lo aprendido con un negocio sirve a los siguientes del mismo rubro)
-- Solo lo usa el servidor/administradores; el cliente no lo ve.
-- ============================================================
CREATE TABLE IF NOT EXISTS public.industry_synonyms (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  industry   TEXT NOT NULL CHECK (length(btrim(industry)) BETWEEN 1 AND 100),  -- rubro normalizado (minúsculas, sin tildes)
  term       TEXT NOT NULL CHECK (length(btrim(term)) BETWEEN 1 AND 60),
  synonyms   TEXT NOT NULL CHECK (length(btrim(synonyms)) BETWEEN 1 AND 500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (industry, term)
);
CREATE INDEX IF NOT EXISTS idx_industry_synonyms_industry ON public.industry_synonyms(industry);

DROP TRIGGER IF EXISTS industry_synonyms_updated_at ON public.industry_synonyms;
CREATE TRIGGER industry_synonyms_updated_at
  BEFORE UPDATE ON public.industry_synonyms
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.industry_synonyms ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admin gestiona vocabulario por rubro" ON public.industry_synonyms;
CREATE POLICY "Admin gestiona vocabulario por rubro" ON public.industry_synonyms FOR ALL
  USING (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND platform_role = 'admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND platform_role = 'admin'));

-- ============================================================
-- Si al re-importar cambia el nombre, la descripción o la categoría, el producto vuelve a la cola de mejora
-- (misma función de la 010, solo agrega el reinicio de enriched_at / review_status).
-- ============================================================
CREATE OR REPLACE FUNCTION public.vx_upsert_catalog_items(
  p_organization_id UUID, p_assistant_id UUID, p_items JSONB, p_replace BOOLEAN DEFAULT false
)
RETURNS TABLE (inserted INTEGER, updated INTEGER, archived INTEGER)
LANGUAGE plpgsql
SET search_path = public, extensions
AS $$
DECLARE
  v_ids UUID[]; v_ins INTEGER := 0; v_upd INTEGER := 0; v_arch INTEGER := 0;
BEGIN
  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) > 2000 THEN
    RAISE EXCEPTION 'p_items debe ser un arreglo de hasta 2000 productos';
  END IF;

  WITH src AS (
    SELECT * FROM jsonb_to_recordset(p_items) AS x(
      sku TEXT, name TEXT, description TEXT, category TEXT, price NUMERIC, available BOOLEAN, image_url TEXT
    )
  ),
  up AS (
    INSERT INTO public.catalog_items AS c (organization_id, assistant_id, sku, name, description, category, price, available, image_url)
    SELECT p_organization_id, p_assistant_id, nullif(btrim(sku), ''), name, description, category, price,
           coalesce(available, true), image_url
    FROM src
    ON CONFLICT (organization_id, sku) WHERE sku IS NOT NULL DO UPDATE SET
      assistant_id = EXCLUDED.assistant_id, name = EXCLUDED.name, description = EXCLUDED.description,
      category = EXCLUDED.category, price = EXCLUDED.price, available = EXCLUDED.available,
      image_url = EXCLUDED.image_url, status = 'active',
      enriched_at = CASE WHEN c.name IS DISTINCT FROM EXCLUDED.name
                           OR c.description IS DISTINCT FROM EXCLUDED.description
                           OR c.category IS DISTINCT FROM EXCLUDED.category
                         THEN NULL ELSE c.enriched_at END,
      review_status = CASE WHEN c.name IS DISTINCT FROM EXCLUDED.name
                             OR c.description IS DISTINCT FROM EXCLUDED.description
                             OR c.category IS DISTINCT FROM EXCLUDED.category
                           THEN 'none' ELSE c.review_status END,
      suggested_description = CASE WHEN c.name IS DISTINCT FROM EXCLUDED.name
                                     OR c.description IS DISTINCT FROM EXCLUDED.description
                                     OR c.category IS DISTINCT FROM EXCLUDED.category
                                   THEN NULL ELSE c.suggested_description END
    RETURNING c.id, (xmax = 0) AS was_insert
  )
  SELECT array_agg(id), count(*) FILTER (WHERE was_insert), count(*) FILTER (WHERE NOT was_insert)
    INTO v_ids, v_ins, v_upd FROM up;

  IF p_replace THEN
    UPDATE public.catalog_items
       SET status = 'archived'
     WHERE organization_id = p_organization_id
       AND status = 'active'
       AND assistant_id IS NOT DISTINCT FROM p_assistant_id
       AND NOT (id = ANY (coalesce(v_ids, ARRAY[]::UUID[])));
    GET DIAGNOSTICS v_arch = ROW_COUNT;
  END IF;

  RETURN QUERY SELECT coalesce(v_ins, 0), coalesce(v_upd, 0), v_arch;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE EXECUTE ON FUNCTION public.vx_upsert_catalog_items(UUID, UUID, JSONB, BOOLEAN) FROM PUBLIC, anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.vx_upsert_catalog_items(UUID, UUID, JSONB, BOOLEAN) TO service_role;
  END IF;
END $$;

-- ============================================================
-- 014_notifications.sql
-- ============================================================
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

-- ============================================================
-- 015_channels.sql
-- ============================================================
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

-- ============================================================
-- 016_whatsapp_baileys.sql
-- ============================================================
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

-- ============================================================
-- 017_whatsapp_queue.sql
-- ============================================================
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

-- ============================================================
-- 018_assistant_builder.sql
-- ============================================================
-- 018: guarda cómo se armó un asistente con el constructor guiado (plantilla, reglas activadas/editadas, herramientas).
-- Segura de repetir. Solo AGREGA una columna; no toca datos. Sin ella el constructor sigue creando el asistente
-- (con sus instrucciones ya compuestas), solo que no puede volver a abrirlo en el constructor.
-- Nota: si otra rama ya usa el número 018, renombra este archivo al siguiente libre (es independiente de las demás).

ALTER TABLE public.assistants
  ADD COLUMN IF NOT EXISTS builder_config JSONB
  CHECK (builder_config IS NULL OR (jsonb_typeof(builder_config) = 'object' AND length(builder_config::text) <= 30000));

-- ============================================================
-- 019_booking.sql
-- ============================================================
-- 019 · Citas (Plan Secretaria)
--  * organizations.booking_settings: horario, duración, capacidad (lo edita un administrador de VORTEX)
--  * appointments.source / notes
--  * vx_book_appointment: reserva atómica (sin dobles reservas aunque lleguen dos mensajes a la vez) e idempotente
--  * notification_log acepta el aviso 'appointment'
-- Segura de repetir.

ALTER TABLE public.organizations ADD COLUMN IF NOT EXISTS booking_settings JSONB;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'organizations_booking_settings_object') THEN
    ALTER TABLE public.organizations ADD CONSTRAINT organizations_booking_settings_object
      CHECK (booking_settings IS NULL OR (jsonb_typeof(booking_settings) = 'object' AND pg_column_size(booking_settings) <= 8000));
  END IF;
END $$;

ALTER TABLE public.appointments ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'manual';
ALTER TABLE public.appointments ADD COLUMN IF NOT EXISTS notes TEXT;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'appointments_source_check') THEN
    ALTER TABLE public.appointments ADD CONSTRAINT appointments_source_check CHECK (source IN ('manual', 'assistant'));
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_appointments_org_start ON public.appointments(organization_id, start_at);

ALTER TABLE public.notification_log DROP CONSTRAINT IF EXISTS notification_log_kind_check;
ALTER TABLE public.notification_log ADD CONSTRAINT notification_log_kind_check
  CHECK (kind IN ('handoff', 'lead_contact', 'test', 'appointment'));

CREATE OR REPLACE FUNCTION public.vx_book_appointment(
  p_org UUID, p_conversation UUID, p_name TEXT, p_contact TEXT, p_service TEXT,
  p_start TIMESTAMPTZ, p_end TIMESTAMPTZ, p_capacity INTEGER, p_status TEXT
) RETURNS TABLE (result TEXT, appointment_id UUID)
LANGUAGE plpgsql AS $$
DECLARE v_id UUID; v_n INTEGER;
BEGIN
  IF p_end <= p_start OR p_capacity < 1 OR p_status NOT IN ('pending', 'confirmed') THEN
    RAISE EXCEPTION 'invalid booking arguments';
  END IF;
  -- Un candado por negocio: dos reservas simultáneas se turnan
  PERFORM pg_advisory_xact_lock(hashtextextended('vx_book:' || p_org::text, 0));

  -- Idempotente: el mismo mensaje reintentado no duplica la cita
  IF p_conversation IS NOT NULL THEN
    SELECT id INTO v_id FROM public.appointments
     WHERE organization_id = p_org AND conversation_id = p_conversation AND start_at = p_start AND status <> 'cancelled' LIMIT 1;
    IF FOUND THEN RETURN QUERY SELECT 'duplicate'::text, v_id; RETURN; END IF;
  END IF;

  SELECT count(*) INTO v_n FROM public.appointments
   WHERE organization_id = p_org AND status IN ('pending', 'confirmed') AND start_at < p_end AND coalesce(end_at, start_at + interval '30 minutes') > p_start;
  IF v_n >= p_capacity THEN RETURN QUERY SELECT 'full'::text, NULL::uuid; RETURN; END IF;

  INSERT INTO public.appointments (organization_id, conversation_id, customer_name, customer_contact, service, start_at, end_at, status, source)
  VALUES (p_org, p_conversation, left(coalesce(nullif(trim(p_name), ''), 'Cliente'), 80), left(p_contact, 60), left(p_service, 120), p_start, p_end, p_status, 'assistant')
  RETURNING id INTO v_id;
  RETURN QUERY SELECT 'booked'::text, v_id;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE EXECUTE ON FUNCTION public.vx_book_appointment(UUID, UUID, TEXT, TEXT, TEXT, TIMESTAMPTZ, TIMESTAMPTZ, INTEGER, TEXT) FROM PUBLIC, anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.vx_book_appointment(UUID, UUID, TEXT, TEXT, TEXT, TIMESTAMPTZ, TIMESTAMPTZ, INTEGER, TEXT) TO service_role;
  END IF;
END $$;

-- ============================================================
-- 020_google_calendar.sql
-- ============================================================
-- 020 · Google Calendar por negocio
--  * organizations.google_calendar_id: ID del calendario que el negocio compartió con la cuenta de servicio de VORTEX
--  * appointments.google_event_id / google_sync_error: vínculo con el evento y último error de sincronización
-- Segura de repetir. Sin las credenciales en Vercel (GOOGLE_SERVICE_ACCOUNT_JSON) no hace nada.

ALTER TABLE public.organizations ADD COLUMN IF NOT EXISTS google_calendar_id TEXT;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'organizations_google_calendar_id_len') THEN
    ALTER TABLE public.organizations ADD CONSTRAINT organizations_google_calendar_id_len
      CHECK (google_calendar_id IS NULL OR (length(google_calendar_id) BETWEEN 3 AND 200 AND google_calendar_id !~ '\s'));
  END IF;
END $$;

ALTER TABLE public.appointments ADD COLUMN IF NOT EXISTS google_event_id TEXT;
ALTER TABLE public.appointments ADD COLUMN IF NOT EXISTS google_sync_error TEXT;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'appointments_google_sync_error_len') THEN
    ALTER TABLE public.appointments ADD CONSTRAINT appointments_google_sync_error_len
      CHECK (google_sync_error IS NULL OR length(google_sync_error) <= 300);
  END IF;
END $$;

-- ============================================================
-- 021_unattended_notices.sql
-- ============================================================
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
