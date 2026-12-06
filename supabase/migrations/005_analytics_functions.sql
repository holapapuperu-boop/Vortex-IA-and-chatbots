-- Estadísticas agregadas para los dashboards (día calendario en hora de El Salvador).

-- Actividad diaria de UNA organización. SECURITY INVOKER: respeta RLS (un cliente solo ve la suya).
CREATE OR REPLACE FUNCTION public.org_daily_activity(p_org uuid, p_days int DEFAULT 60)
RETURNS TABLE (day date, conversations int, replies int, appointments int)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH d AS (
    SELECT g::date AS day
    FROM generate_series(
      (now() AT TIME ZONE 'America/El_Salvador')::date - (p_days - 1),
      (now() AT TIME ZONE 'America/El_Salvador')::date,
      interval '1 day') g
  )
  SELECT d.day,
    (SELECT count(*) FROM conversations c WHERE c.organization_id = p_org
       AND c.created_at >= (d.day::timestamp AT TIME ZONE 'America/El_Salvador')
       AND c.created_at <  ((d.day + 1)::timestamp AT TIME ZONE 'America/El_Salvador'))::int,
    (SELECT count(*) FROM usage_records u WHERE u.organization_id = p_org AND u.usage_type = 'chat'
       AND u.created_at >= (d.day::timestamp AT TIME ZONE 'America/El_Salvador')
       AND u.created_at <  ((d.day + 1)::timestamp AT TIME ZONE 'America/El_Salvador'))::int,
    (SELECT count(*) FROM appointments a WHERE a.organization_id = p_org
       AND a.created_at >= (d.day::timestamp AT TIME ZONE 'America/El_Salvador')
       AND a.created_at <  ((d.day + 1)::timestamp AT TIME ZONE 'America/El_Salvador'))::int
  FROM d ORDER BY d.day;
$$;

-- Actividad diaria de TODA la plataforma (solo service role: la llama el panel admin desde el servidor).
CREATE OR REPLACE FUNCTION public.platform_daily_activity(p_days int DEFAULT 30)
RETURNS TABLE (day date, conversations int, replies int)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH d AS (
    SELECT g::date AS day
    FROM generate_series(
      (now() AT TIME ZONE 'America/El_Salvador')::date - (p_days - 1),
      (now() AT TIME ZONE 'America/El_Salvador')::date,
      interval '1 day') g
  )
  SELECT d.day,
    (SELECT count(*) FROM conversations c
       WHERE c.created_at >= (d.day::timestamp AT TIME ZONE 'America/El_Salvador')
         AND c.created_at <  ((d.day + 1)::timestamp AT TIME ZONE 'America/El_Salvador'))::int,
    (SELECT count(*) FROM usage_records u WHERE u.usage_type = 'chat'
       AND u.created_at >= (d.day::timestamp AT TIME ZONE 'America/El_Salvador')
       AND u.created_at <  ((d.day + 1)::timestamp AT TIME ZONE 'America/El_Salvador'))::int
  FROM d ORDER BY d.day;
$$;

-- Consumo por organización desde una fecha (mes en curso).
CREATE OR REPLACE FUNCTION public.platform_org_usage(p_since timestamptz)
RETURNS TABLE (organization_id uuid, replies int, conversations int)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT o.id,
    (SELECT count(*) FROM usage_records u WHERE u.organization_id = o.id AND u.usage_type = 'chat' AND u.created_at >= p_since)::int,
    (SELECT count(*) FROM conversations c WHERE c.organization_id = o.id AND c.created_at >= p_since)::int
  FROM organizations o;
$$;

-- Cobros completados por mes (últimos p_months, incluye meses en cero).
CREATE OR REPLACE FUNCTION public.platform_revenue_by_month(p_months int DEFAULT 6)
RETURNS TABLE (month text, amount numeric)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH m AS (
    SELECT date_trunc('month', (now() AT TIME ZONE 'America/El_Salvador')) - (g || ' months')::interval AS start
    FROM generate_series(p_months - 1, 0, -1) g
  )
  SELECT to_char(m.start, 'YYYY-MM'),
    COALESCE((SELECT sum(p.amount) FROM payments p
      WHERE p.status = 'completed'
        AND (COALESCE(p.paid_at, p.created_at) AT TIME ZONE 'America/El_Salvador') >= m.start
        AND (COALESCE(p.paid_at, p.created_at) AT TIME ZONE 'America/El_Salvador') < m.start + interval '1 month'), 0)
  FROM m ORDER BY 1;
$$;

-- Las funciones de plataforma solo las ejecuta el servidor con service role.
REVOKE EXECUTE ON FUNCTION public.platform_daily_activity(int) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.platform_org_usage(timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.platform_revenue_by_month(int) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.org_daily_activity(uuid, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.org_daily_activity(uuid, int) TO authenticated;
GRANT EXECUTE ON FUNCTION public.platform_daily_activity(int) TO service_role;
GRANT EXECUTE ON FUNCTION public.platform_org_usage(timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.platform_revenue_by_month(int) TO service_role;
