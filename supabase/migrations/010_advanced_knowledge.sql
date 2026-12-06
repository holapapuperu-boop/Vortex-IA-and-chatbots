-- 010: conocimiento avanzado = catálogo estructurado + documentos (trozos) + búsqueda de texto en español.
-- Segura de repetir. Solo AGREGA tablas/funciones; no toca `knowledge_entries` ni nada existente.
-- Nada la usa todavía hasta que el Engine se conecte (siguiente paso). Escritura: solo servidor/administradores.

CREATE EXTENSION IF NOT EXISTS unaccent;

-- "examen" y "exámen" deben encontrarse entre sí. unaccent() no es IMMUTABLE, así que se envuelve
-- (necesario para usarla en columnas generadas e índices).
CREATE OR REPLACE FUNCTION public.vx_unaccent(input TEXT)
RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
SET search_path = public, extensions
AS $$ SELECT unaccent(input) $$;

-- ============================================================
-- Catálogo de productos o servicios (con estructura, no como texto suelto)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.catalog_items (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  assistant_id    UUID REFERENCES public.assistants(id) ON DELETE CASCADE,  -- NULL = para todos los asistentes del negocio
  sku             TEXT,
  name            TEXT NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 200),
  description     TEXT CHECK (description IS NULL OR length(description) <= 4000),
  category        TEXT CHECK (category IS NULL OR length(category) <= 100),
  price           NUMERIC(12,2) CHECK (price IS NULL OR price >= 0),   -- NULL = "consultar precio"
  currency        TEXT NOT NULL DEFAULT 'USD',
  available       BOOLEAN NOT NULL DEFAULT true,
  image_url       TEXT CHECK (image_url IS NULL OR image_url ~* '^https://'),
  extra           JSONB NOT NULL DEFAULT '{}',
  status          TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  search          TSVECTOR GENERATED ALWAYS AS (
    to_tsvector('spanish', public.vx_unaccent(
      coalesce(name, '') || ' ' || coalesce(category, '') || ' ' || coalesce(sku, '') || ' ' || coalesce(description, '')
    ))
  ) STORED
);
-- Un mismo código (SKU) no se repite dentro de un negocio (permite re-importar actualizando)
CREATE UNIQUE INDEX IF NOT EXISTS idx_catalog_items_org_sku ON public.catalog_items(organization_id, sku) WHERE sku IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_catalog_items_org ON public.catalog_items(organization_id, status);
CREATE INDEX IF NOT EXISTS idx_catalog_items_search ON public.catalog_items USING GIN (search);

DROP TRIGGER IF EXISTS catalog_items_updated_at ON public.catalog_items;
CREATE TRIGGER catalog_items_updated_at
  BEFORE UPDATE ON public.catalog_items
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ============================================================
-- Documentos subidos (PDF, Excel/CSV con texto, enlaces) y sus trozos
-- ============================================================
CREATE TABLE IF NOT EXISTS public.knowledge_documents (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  assistant_id    UUID REFERENCES public.assistants(id) ON DELETE CASCADE,
  title           TEXT NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 200),
  source_type     TEXT NOT NULL CHECK (source_type IN ('file', 'url', 'text')),
  file_name       TEXT,
  mime_type       TEXT,
  status          TEXT NOT NULL DEFAULT 'processing' CHECK (status IN ('processing', 'ready', 'failed', 'archived')),
  error           TEXT,
  char_count      INTEGER NOT NULL DEFAULT 0 CHECK (char_count >= 0),
  created_by      UUID REFERENCES public.profiles(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_knowledge_documents_org ON public.knowledge_documents(organization_id, status);

DROP TRIGGER IF EXISTS knowledge_documents_updated_at ON public.knowledge_documents;
CREATE TRIGGER knowledge_documents_updated_at
  BEFORE UPDATE ON public.knowledge_documents
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

CREATE TABLE IF NOT EXISTS public.knowledge_chunks (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id     UUID NOT NULL REFERENCES public.knowledge_documents(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  assistant_id    UUID REFERENCES public.assistants(id) ON DELETE CASCADE,
  chunk_index     INTEGER NOT NULL CHECK (chunk_index >= 0),
  content         TEXT NOT NULL CHECK (length(content) BETWEEN 1 AND 5000),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (document_id, chunk_index),
  search          TSVECTOR GENERATED ALWAYS AS (to_tsvector('spanish', public.vx_unaccent(content))) STORED
);
CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_org ON public.knowledge_chunks(organization_id);
CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_search ON public.knowledge_chunks USING GIN (search);

-- Documento, trozos y asistente deben ser del mismo negocio (nadie mezcla negocios)
CREATE OR REPLACE FUNCTION public.vx_check_same_org()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE doc_org UUID; asst_org UUID;
BEGIN
  IF TG_TABLE_NAME = 'knowledge_chunks' THEN
    SELECT organization_id INTO doc_org FROM public.knowledge_documents WHERE id = NEW.document_id;
    IF doc_org IS DISTINCT FROM NEW.organization_id THEN
      RAISE EXCEPTION 'el trozo y su documento son de negocios distintos';
    END IF;
  END IF;
  IF NEW.assistant_id IS NOT NULL THEN
    SELECT organization_id INTO asst_org FROM public.assistants WHERE id = NEW.assistant_id;
    IF asst_org IS DISTINCT FROM NEW.organization_id THEN
      RAISE EXCEPTION 'el asistente es de otro negocio';
    END IF;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS catalog_items_same_org ON public.catalog_items;
CREATE TRIGGER catalog_items_same_org BEFORE INSERT OR UPDATE ON public.catalog_items
  FOR EACH ROW EXECUTE FUNCTION public.vx_check_same_org();
DROP TRIGGER IF EXISTS knowledge_documents_same_org ON public.knowledge_documents;
CREATE TRIGGER knowledge_documents_same_org BEFORE INSERT OR UPDATE ON public.knowledge_documents
  FOR EACH ROW EXECUTE FUNCTION public.vx_check_same_org();
DROP TRIGGER IF EXISTS knowledge_chunks_same_org ON public.knowledge_chunks;
CREATE TRIGGER knowledge_chunks_same_org BEFORE INSERT OR UPDATE ON public.knowledge_chunks
  FOR EACH ROW EXECUTE FUNCTION public.vx_check_same_org();

-- ============================================================
-- RLS: administradores de VORTEX escriben; el cliente solo LEE lo de su negocio
-- ============================================================
ALTER TABLE public.catalog_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.knowledge_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.knowledge_chunks ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['catalog_items', 'knowledge_documents', 'knowledge_chunks'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS "Admin gestiona %1$s" ON public.%1$I', t);
    EXECUTE format($p$CREATE POLICY "Admin gestiona %1$s" ON public.%1$I FOR ALL
      USING (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND platform_role = 'admin'))
      WITH CHECK (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND platform_role = 'admin'))$p$, t);
    EXECUTE format('DROP POLICY IF EXISTS "Cliente lee %1$s" ON public.%1$I', t);
    EXECUTE format($p$CREATE POLICY "Cliente lee %1$s" ON public.%1$I FOR SELECT
      USING (EXISTS (
        SELECT 1 FROM public.organization_members m
        WHERE m.organization_id = %1$I.organization_id AND m.user_id = auth.uid() AND m.status = 'active'
      ))$p$, t);
  END LOOP;
END $$;

-- ============================================================
-- Búsqueda: los trozos / productos más relevantes para una pregunta (siempre dentro de UN negocio)
-- ============================================================
-- La pregunta se convierte en una búsqueda "cualquiera de estas palabras" (OR); gana quien coincide con más.
CREATE OR REPLACE FUNCTION public.vx_query(question TEXT)
RETURNS TSQUERY
LANGUAGE sql IMMUTABLE PARALLEL SAFE
SET search_path = public, extensions
AS $$
  SELECT CASE
    WHEN btrim(coalesce(question, '')) = '' THEN NULL
    WHEN numnode(plainto_tsquery('spanish', public.vx_unaccent(question))) = 0 THEN NULL
    ELSE replace(plainto_tsquery('spanish', public.vx_unaccent(question))::text, ' & ', ' | ')::tsquery
  END
$$;

CREATE OR REPLACE FUNCTION public.search_knowledge_chunks(
  p_organization_id UUID, p_assistant_id UUID, p_question TEXT, p_limit INTEGER DEFAULT 6
)
RETURNS TABLE (chunk_id UUID, document_id UUID, title TEXT, content TEXT, rank REAL)
LANGUAGE sql STABLE
SET search_path = public, extensions
AS $$
  SELECT c.id, c.document_id, d.title, c.content, ts_rank_cd(c.search, q.query) AS rank
  FROM public.knowledge_chunks c
  JOIN public.knowledge_documents d ON d.id = c.document_id AND d.status = 'ready'
  CROSS JOIN (SELECT public.vx_query(p_question) AS query) q
  WHERE q.query IS NOT NULL
    AND c.organization_id = p_organization_id
    AND (c.assistant_id IS NULL OR c.assistant_id = p_assistant_id)
    AND c.search @@ q.query
  ORDER BY rank DESC, c.chunk_index
  LIMIT LEAST(GREATEST(p_limit, 1), 20)
$$;

CREATE OR REPLACE FUNCTION public.search_catalog_items(
  p_organization_id UUID, p_assistant_id UUID, p_question TEXT, p_limit INTEGER DEFAULT 8
)
RETURNS TABLE (item_id UUID, sku TEXT, name TEXT, description TEXT, category TEXT,
               price NUMERIC, currency TEXT, available BOOLEAN, image_url TEXT, rank REAL)
LANGUAGE sql STABLE
SET search_path = public, extensions
AS $$
  SELECT i.id, i.sku, i.name, i.description, i.category, i.price, i.currency, i.available, i.image_url,
         ts_rank_cd(i.search, q.query) AS rank
  FROM public.catalog_items i
  CROSS JOIN (SELECT public.vx_query(p_question) AS query) q
  WHERE q.query IS NOT NULL
    AND i.organization_id = p_organization_id
    AND i.status = 'active'
    AND (i.assistant_id IS NULL OR i.assistant_id = p_assistant_id)
    AND i.search @@ q.query
  ORDER BY rank DESC, i.name
  LIMIT LEAST(GREATEST(p_limit, 1), 20)
$$;

-- ============================================================
-- Importación masiva (Excel/CSV): crea o actualiza por código (SKU). Opcionalmente archiva lo que no vino.
-- SECURITY INVOKER: se aplican las políticas RLS (solo administradores escriben; el servidor usa clave de servicio).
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
      image_url = EXCLUDED.image_url, status = 'active'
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

-- Solo el servidor (clave de servicio) debe llamarla directamente
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE EXECUTE ON FUNCTION public.vx_upsert_catalog_items(UUID, UUID, JSONB, BOOLEAN) FROM PUBLIC, anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.vx_upsert_catalog_items(UUID, UUID, JSONB, BOOLEAN) TO service_role;
  END IF;
END $$;
