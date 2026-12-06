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
