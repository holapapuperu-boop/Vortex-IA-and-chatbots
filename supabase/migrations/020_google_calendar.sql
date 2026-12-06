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
