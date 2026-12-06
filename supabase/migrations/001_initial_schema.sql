-- ============================================================
-- VORTEX Platform — Schema inicial
-- Migración 001
-- ============================================================

-- Extensiones
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================
-- PROFILES
-- ============================================================
CREATE TABLE public.profiles (
  id              UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name       TEXT,
  email           TEXT NOT NULL,
  avatar_url      TEXT,
  platform_role   TEXT NOT NULL DEFAULT 'client' CHECK (platform_role IN ('admin', 'client')),
  theme_preference TEXT NOT NULL DEFAULT 'dark' CHECK (theme_preference IN ('dark', 'light', 'system')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Perfil propio visible" ON public.profiles
  FOR SELECT USING (auth.uid() = id);

CREATE POLICY "Perfil propio editable" ON public.profiles
  FOR UPDATE USING (auth.uid() = id);

CREATE POLICY "Admin ve todos los perfiles" ON public.profiles
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.platform_role = 'admin'
    )
  );

-- Trigger: auto-create profile al registrar usuario
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1))
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Trigger: updated_at automático
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

CREATE TRIGGER profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ============================================================
-- ORGANIZATIONS
-- ============================================================
CREATE TABLE public.organizations (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name           TEXT NOT NULL,
  slug           TEXT NOT NULL UNIQUE,
  description    TEXT,
  business_type  TEXT,
  contact_email  TEXT,
  phone          TEXT,
  address        TEXT,
  timezone       TEXT NOT NULL DEFAULT 'America/El_Salvador',
  currency       TEXT NOT NULL DEFAULT 'USD',
  status         TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'cancelled')),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin puede todo en organizations" ON public.organizations
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND platform_role = 'admin'
    )
  );

CREATE POLICY "Cliente ve su organización" ON public.organizations
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.organization_members
      WHERE organization_id = organizations.id
        AND user_id = auth.uid()
        AND status = 'active'
    )
  );

CREATE TRIGGER organizations_updated_at
  BEFORE UPDATE ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ============================================================
-- ORGANIZATION_MEMBERS
-- ============================================================
CREATE TABLE public.organization_members (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id         UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role            TEXT NOT NULL DEFAULT 'owner' CHECK (role IN ('owner', 'manager', 'staff')),
  status          TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(organization_id, user_id)
);

ALTER TABLE public.organization_members ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin puede todo en members" ON public.organization_members
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND platform_role = 'admin'
    )
  );

CREATE POLICY "Cliente ve sus membresías" ON public.organization_members
  FOR SELECT USING (user_id = auth.uid());

CREATE INDEX idx_org_members_user ON public.organization_members(user_id);
CREATE INDEX idx_org_members_org ON public.organization_members(organization_id);

-- ============================================================
-- INVITATIONS
-- ============================================================
CREATE TABLE public.invitations (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  email           TEXT NOT NULL,
  role            TEXT NOT NULL DEFAULT 'owner' CHECK (role IN ('owner', 'manager', 'staff')),
  token_hash      TEXT NOT NULL UNIQUE,
  expires_at      TIMESTAMPTZ NOT NULL,
  accepted_at     TIMESTAMPTZ,
  created_by      UUID NOT NULL REFERENCES public.profiles(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.invitations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin puede todo en invitations" ON public.invitations
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND platform_role = 'admin'
    )
  );

CREATE POLICY "Invitación visible por token (pública para verificar)" ON public.invitations
  FOR SELECT USING (true); -- Se filtra por token_hash en la query

CREATE INDEX idx_invitations_token ON public.invitations(token_hash);
CREATE INDEX idx_invitations_email ON public.invitations(email);

-- ============================================================
-- PLANS
-- ============================================================
CREATE TABLE public.plans (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name            TEXT NOT NULL,
  description     TEXT,
  monthly_price   NUMERIC(10,2) NOT NULL,
  setup_price     NUMERIC(10,2) NOT NULL DEFAULT 0,
  currency        TEXT NOT NULL DEFAULT 'USD',
  message_limit   INTEGER NOT NULL DEFAULT 1000,
  assistant_limit INTEGER NOT NULL DEFAULT 1,
  features        JSONB NOT NULL DEFAULT '[]',
  status          TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived'))
);

ALTER TABLE public.plans ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Plans visibles para todos los autenticados" ON public.plans
  FOR SELECT USING (auth.role() = 'authenticated');

CREATE POLICY "Solo admin puede modificar plans" ON public.plans
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND platform_role = 'admin'
    )
  );

-- Seed de planes iniciales
INSERT INTO public.plans (name, description, monthly_price, setup_price, message_limit, assistant_limit, features) VALUES
  ('Básico', 'Ideal para comenzar', 49.00, 99.00, 1000, 1, '["Asistente IA", "Conversaciones web", "Soporte email"]'),
  ('Profesional', 'Para negocios en crecimiento', 99.00, 149.00, 5000, 3, '["Todo en Básico", "WhatsApp", "Citas", "Estadísticas"]'),
  ('Empresa', 'Solución completa', 199.00, 199.00, 20000, 10, '["Todo en Profesional", "Integraciones avanzadas", "Soporte prioritario"]');

-- ============================================================
-- SUBSCRIPTIONS
-- ============================================================
CREATE TABLE public.subscriptions (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id         UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  plan_id                 UUID NOT NULL REFERENCES public.plans(id),
  payment_provider        TEXT,
  provider_customer_id    TEXT,
  provider_subscription_id TEXT,
  status                  TEXT NOT NULL DEFAULT 'trialing' CHECK (status IN ('active', 'past_due', 'cancelled', 'trialing')),
  current_period_start    TIMESTAMPTZ,
  current_period_end      TIMESTAMPTZ,
  cancel_at_period_end    BOOLEAN NOT NULL DEFAULT false,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin ve todas las suscripciones" ON public.subscriptions
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND platform_role = 'admin'
    )
  );

CREATE POLICY "Cliente ve su suscripción" ON public.subscriptions
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.organization_members
      WHERE organization_id = subscriptions.organization_id
        AND user_id = auth.uid()
        AND status = 'active'
    )
  );

CREATE TRIGGER subscriptions_updated_at
  BEFORE UPDATE ON public.subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

CREATE INDEX idx_subscriptions_org ON public.subscriptions(organization_id);

-- ============================================================
-- ASSISTANTS
-- ============================================================
CREATE TABLE public.assistants (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id     UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name                TEXT NOT NULL,
  description         TEXT,
  provider            TEXT NOT NULL DEFAULT 'gemini',
  model               TEXT NOT NULL DEFAULT 'gemini-1.5-flash',
  system_instructions TEXT,
  temperature         NUMERIC(3,2) NOT NULL DEFAULT 0.7 CHECK (temperature >= 0 AND temperature <= 2),
  status              TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('active', 'inactive', 'draft')),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.assistants ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin puede todo en assistants" ON public.assistants
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND platform_role = 'admin'
    )
  );

CREATE POLICY "Cliente ve y edita sus asistentes" ON public.assistants
  USING (
    EXISTS (
      SELECT 1 FROM public.organization_members
      WHERE organization_id = assistants.organization_id
        AND user_id = auth.uid()
        AND status = 'active'
    )
  );

CREATE TRIGGER assistants_updated_at
  BEFORE UPDATE ON public.assistants
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

CREATE INDEX idx_assistants_org ON public.assistants(organization_id);

-- ============================================================
-- KNOWLEDGE_ENTRIES
-- ============================================================
CREATE TABLE public.knowledge_entries (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  assistant_id    UUID REFERENCES public.assistants(id) ON DELETE SET NULL,
  title           TEXT NOT NULL,
  content         TEXT NOT NULL,
  category        TEXT,
  status          TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'draft')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.knowledge_entries ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Acceso por organización en knowledge" ON public.knowledge_entries
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND (
        p.platform_role = 'admin' OR
        EXISTS (
          SELECT 1 FROM public.organization_members om
          WHERE om.organization_id = knowledge_entries.organization_id
            AND om.user_id = auth.uid()
            AND om.status = 'active'
        )
      )
    )
  );

CREATE TRIGGER knowledge_entries_updated_at
  BEFORE UPDATE ON public.knowledge_entries
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

CREATE INDEX idx_knowledge_org ON public.knowledge_entries(organization_id);
CREATE INDEX idx_knowledge_assistant ON public.knowledge_entries(assistant_id);

-- ============================================================
-- CONVERSATIONS
-- ============================================================
CREATE TABLE public.conversations (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  assistant_id     UUID NOT NULL REFERENCES public.assistants(id),
  external_contact TEXT,
  channel          TEXT NOT NULL DEFAULT 'web' CHECK (channel IN ('web', 'whatsapp', 'api')),
  status           TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed', 'pending')),
  assigned_to      UUID REFERENCES public.profiles(id),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Acceso por organización en conversations" ON public.conversations
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND (
        p.platform_role = 'admin' OR
        EXISTS (
          SELECT 1 FROM public.organization_members om
          WHERE om.organization_id = conversations.organization_id
            AND om.user_id = auth.uid()
            AND om.status = 'active'
        )
      )
    )
  );

CREATE TRIGGER conversations_updated_at
  BEFORE UPDATE ON public.conversations
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

CREATE INDEX idx_conversations_org ON public.conversations(organization_id);
CREATE INDEX idx_conversations_assistant ON public.conversations(assistant_id);
CREATE INDEX idx_conversations_status ON public.conversations(status);

-- ============================================================
-- MESSAGES
-- ============================================================
CREATE TABLE public.messages (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  sender_type     TEXT NOT NULL CHECK (sender_type IN ('user', 'assistant', 'system')),
  content         TEXT NOT NULL,
  metadata        JSONB,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Acceso por organización en messages" ON public.messages
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND (
        p.platform_role = 'admin' OR
        EXISTS (
          SELECT 1 FROM public.organization_members om
          WHERE om.organization_id = messages.organization_id
            AND om.user_id = auth.uid()
            AND om.status = 'active'
        )
      )
    )
  );

CREATE INDEX idx_messages_conversation ON public.messages(conversation_id);
CREATE INDEX idx_messages_org ON public.messages(organization_id);
CREATE INDEX idx_messages_created ON public.messages(created_at DESC);

-- ============================================================
-- APPOINTMENTS
-- ============================================================
CREATE TABLE public.appointments (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  conversation_id  UUID REFERENCES public.conversations(id) ON DELETE SET NULL,
  customer_name    TEXT NOT NULL,
  customer_contact TEXT,
  service          TEXT,
  start_at         TIMESTAMPTZ NOT NULL,
  end_at           TIMESTAMPTZ,
  status           TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'cancelled', 'completed')),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Acceso por organización en appointments" ON public.appointments
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND (
        p.platform_role = 'admin' OR
        EXISTS (
          SELECT 1 FROM public.organization_members om
          WHERE om.organization_id = appointments.organization_id
            AND om.user_id = auth.uid()
            AND om.status = 'active'
        )
      )
    )
  );

CREATE TRIGGER appointments_updated_at
  BEFORE UPDATE ON public.appointments
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

CREATE INDEX idx_appointments_org ON public.appointments(organization_id);
CREATE INDEX idx_appointments_start ON public.appointments(start_at);

-- ============================================================
-- INTEGRATIONS
-- ============================================================
CREATE TABLE public.integrations (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id       UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  provider              TEXT NOT NULL,
  integration_type      TEXT NOT NULL,
  encrypted_credentials TEXT, -- Encriptado con pgcrypto en server
  status                TEXT NOT NULL DEFAULT 'inactive' CHECK (status IN ('active', 'inactive', 'error')),
  configuration         JSONB,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.integrations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Acceso por organización en integrations" ON public.integrations
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND (
        p.platform_role = 'admin' OR
        EXISTS (
          SELECT 1 FROM public.organization_members om
          WHERE om.organization_id = integrations.organization_id
            AND om.user_id = auth.uid()
            AND om.status = 'active'
        )
      )
    )
  );

CREATE TRIGGER integrations_updated_at
  BEFORE UPDATE ON public.integrations
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ============================================================
-- USAGE_RECORDS
-- ============================================================
CREATE TABLE public.usage_records (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  assistant_id    UUID REFERENCES public.assistants(id) ON DELETE SET NULL,
  provider        TEXT NOT NULL,
  model           TEXT NOT NULL,
  input_tokens    INTEGER NOT NULL DEFAULT 0,
  output_tokens   INTEGER NOT NULL DEFAULT 0,
  total_cost      NUMERIC(10,6) NOT NULL DEFAULT 0,
  usage_type      TEXT NOT NULL DEFAULT 'chat',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.usage_records ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin ve todo en usage_records" ON public.usage_records
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND platform_role = 'admin'
    )
  );

CREATE POLICY "Cliente ve su propio uso" ON public.usage_records
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.organization_members
      WHERE organization_id = usage_records.organization_id
        AND user_id = auth.uid()
        AND status = 'active'
    )
  );

CREATE INDEX idx_usage_org ON public.usage_records(organization_id);
CREATE INDEX idx_usage_created ON public.usage_records(created_at DESC);

-- ============================================================
-- PAYMENTS
-- ============================================================
CREATE TABLE public.payments (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id    UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  subscription_id    UUID REFERENCES public.subscriptions(id),
  provider           TEXT NOT NULL,
  provider_payment_id TEXT,
  amount             NUMERIC(10,2) NOT NULL,
  currency           TEXT NOT NULL DEFAULT 'USD',
  status             TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'failed', 'refunded')),
  paid_at            TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin ve todos los pagos" ON public.payments
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND platform_role = 'admin'
    )
  );

CREATE POLICY "Cliente ve sus pagos" ON public.payments
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.organization_members
      WHERE organization_id = payments.organization_id
        AND user_id = auth.uid()
        AND status = 'active'
    )
  );

CREATE INDEX idx_payments_org ON public.payments(organization_id);
