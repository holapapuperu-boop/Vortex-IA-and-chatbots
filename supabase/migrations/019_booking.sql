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
