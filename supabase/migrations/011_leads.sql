-- 011: solicitudes de contacto (leads) y motivo de transferencia a una persona.
-- Segura de repetir. Solo agrega. Las solicitudes las crea el SERVIDOR (clave de servicio) tras verificar la sesión
-- del chat; el cliente del negocio las LEE y las gestiona desde la app (no escribe directo en la base).

ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS handoff_reason TEXT
  CHECK (handoff_reason IS NULL OR handoff_reason IN ('venta', 'cita', 'queja', 'consulta', 'otra'));

CREATE TABLE IF NOT EXISTS public.leads (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  assistant_id    UUID REFERENCES public.assistants(id) ON DELETE SET NULL,
  conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  reason          TEXT NOT NULL DEFAULT 'otra' CHECK (reason IN ('venta', 'cita', 'queja', 'consulta', 'otra')),
  name            TEXT CHECK (name IS NULL OR length(btrim(name)) BETWEEN 1 AND 120),
  phone           TEXT CHECK (phone IS NULL OR phone ~ '^\+?[0-9][0-9 ()-]{5,19}$'),
  email           TEXT CHECK (email IS NULL OR (length(email) <= 200 AND email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  note            TEXT CHECK (note IS NULL OR length(note) <= 1000),
  status          TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'closed')),
  contacted_by    UUID REFERENCES public.profiles(id),
  contacted_at    TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- Una solicitud por conversación: si el cliente corrige sus datos se actualiza la misma
  UNIQUE (conversation_id),
  -- Hace falta al menos una forma de contactar
  CONSTRAINT lead_has_contact CHECK (phone IS NOT NULL OR email IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_leads_org_status ON public.leads(organization_id, status, created_at DESC);

DROP TRIGGER IF EXISTS leads_updated_at ON public.leads;
CREATE TRIGGER leads_updated_at BEFORE UPDATE ON public.leads
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- La conversación debe ser del mismo negocio
CREATE OR REPLACE FUNCTION public.vx_leads_check_org()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.conversations c WHERE c.id = NEW.conversation_id AND c.organization_id = NEW.organization_id
  ) THEN
    RAISE EXCEPTION 'la conversación es de otro negocio';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS leads_same_org ON public.leads;
CREATE TRIGGER leads_same_org BEFORE INSERT OR UPDATE OF conversation_id, organization_id ON public.leads
  FOR EACH ROW EXECUTE FUNCTION public.vx_leads_check_org();

ALTER TABLE public.leads ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin gestiona leads" ON public.leads;
CREATE POLICY "Admin gestiona leads" ON public.leads FOR ALL
  USING (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND platform_role = 'admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND platform_role = 'admin'));

DROP POLICY IF EXISTS "Cliente lee sus leads" ON public.leads;
CREATE POLICY "Cliente lee sus leads" ON public.leads FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM public.organization_members m
    WHERE m.organization_id = leads.organization_id AND m.user_id = auth.uid() AND m.status = 'active'
  ));
