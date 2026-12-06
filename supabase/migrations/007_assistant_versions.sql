-- 007: versiones de configuración del asistente + nivel de plan.
-- Segura de repetir. NO borra ni modifica datos existentes (solo agrega).
-- Nada la lee todavía: el chat actual sigue usando la tabla `assistants` como hasta hoy.

-- 1) Nivel de plan (atencion | secretaria | maximo). Los precios siguen en `plans`.
ALTER TABLE public.plans
  ADD COLUMN IF NOT EXISTS tier TEXT
  CHECK (tier IS NULL OR tier IN ('atencion', 'secretaria', 'maximo'));

-- Solo rellena planes que aún no tienen nivel (los 3 planes iniciales del seed).
UPDATE public.plans SET tier = 'atencion'   WHERE tier IS NULL AND name = 'Básico';
UPDATE public.plans SET tier = 'secretaria' WHERE tier IS NULL AND name = 'Profesional';
UPDATE public.plans SET tier = 'maximo'     WHERE tier IS NULL AND name = 'Empresa';

-- 2) Versiones de configuración (borrador -> publicada -> archivada)
CREATE TABLE IF NOT EXISTS public.assistant_versions (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assistant_id     UUID NOT NULL REFERENCES public.assistants(id) ON DELETE CASCADE,
  organization_id  UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  version          INTEGER NOT NULL CHECK (version > 0),
  status           TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  config           JSONB NOT NULL,                      -- contrato AssistantConfig v1 (src/lib/assistant-config)
  ai_assisted      BOOLEAN NOT NULL DEFAULT false,      -- true si la IA sugirió parte de la configuración
  created_by       UUID REFERENCES public.profiles(id),
  published_by     UUID REFERENCES public.profiles(id),
  published_at     TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (assistant_id, version),
  -- Nada queda publicado sin que una persona lo haya aprobado.
  CONSTRAINT published_requires_approver
    CHECK (status <> 'published' OR (published_by IS NOT NULL AND published_at IS NOT NULL))
);

-- Una sola versión publicada por asistente
CREATE UNIQUE INDEX IF NOT EXISTS idx_assistant_versions_one_published
  ON public.assistant_versions(assistant_id) WHERE status = 'published';
CREATE INDEX IF NOT EXISTS idx_assistant_versions_org ON public.assistant_versions(organization_id);

-- La organización de la versión debe ser la del asistente (nadie puede mezclar negocios)
CREATE OR REPLACE FUNCTION public.assistant_versions_check_org()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.assistants a
    WHERE a.id = NEW.assistant_id AND a.organization_id = NEW.organization_id
  ) THEN
    RAISE EXCEPTION 'assistant_versions.organization_id no coincide con el asistente';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS assistant_versions_check_org ON public.assistant_versions;
CREATE TRIGGER assistant_versions_check_org
  BEFORE INSERT OR UPDATE OF assistant_id, organization_id ON public.assistant_versions
  FOR EACH ROW EXECUTE FUNCTION public.assistant_versions_check_org();

-- 3) RLS: solo administradores de VORTEX escriben; el cliente solo LEE la versión publicada de su negocio.
ALTER TABLE public.assistant_versions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin gestiona versiones" ON public.assistant_versions;
CREATE POLICY "Admin gestiona versiones" ON public.assistant_versions
  FOR ALL
  USING (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND platform_role = 'admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND platform_role = 'admin'));

DROP POLICY IF EXISTS "Cliente ve versión publicada" ON public.assistant_versions;
CREATE POLICY "Cliente ve versión publicada" ON public.assistant_versions
  FOR SELECT
  USING (
    status = 'published'
    AND EXISTS (
      SELECT 1 FROM public.organization_members m
      WHERE m.organization_id = assistant_versions.organization_id
        AND m.user_id = auth.uid()
        AND m.status = 'active'
    )
  );
