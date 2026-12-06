-- 012: preguntas que el asistente no supo contestar (para que VORTEX agregue esa información).
-- Segura de repetir. Solo agrega. Las crea el SERVIDOR (clave de servicio) cuando el asistente transfiere una
-- conversación por "consulta" u "otra" (falta de información); VORTEX las revisa y marca como resueltas o ignoradas.

CREATE TABLE IF NOT EXISTS public.unanswered_questions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  assistant_id    UUID REFERENCES public.assistants(id) ON DELETE SET NULL,
  conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  question        TEXT NOT NULL CHECK (length(btrim(question)) BETWEEN 1 AND 500),
  reason          TEXT NOT NULL DEFAULT 'otra' CHECK (reason IN ('consulta', 'otra')),
  status          TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'ignored')),
  resolved_by     UUID REFERENCES public.profiles(id),
  resolved_at     TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- Una por conversación (la conversación queda pendiente al transferir)
  UNIQUE (conversation_id)
);
CREATE INDEX IF NOT EXISTS idx_unanswered_org_status ON public.unanswered_questions(organization_id, status, created_at DESC);

CREATE OR REPLACE FUNCTION public.vx_unanswered_check_org()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.conversations c WHERE c.id = NEW.conversation_id AND c.organization_id = NEW.organization_id
  ) THEN
    RAISE EXCEPTION 'la conversación es de otro negocio';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS unanswered_same_org ON public.unanswered_questions;
CREATE TRIGGER unanswered_same_org BEFORE INSERT OR UPDATE OF conversation_id, organization_id ON public.unanswered_questions
  FOR EACH ROW EXECUTE FUNCTION public.vx_unanswered_check_org();

ALTER TABLE public.unanswered_questions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin gestiona preguntas sin respuesta" ON public.unanswered_questions;
CREATE POLICY "Admin gestiona preguntas sin respuesta" ON public.unanswered_questions FOR ALL
  USING (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND platform_role = 'admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND platform_role = 'admin'));
-- El cliente (negocio) no tiene acceso directo: lo gestiona VORTEX.
