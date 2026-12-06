-- ============================================================
-- Migración 005: RPCs atómicos para pagos y cuotas de IA
-- ============================================================

-- 1. Registro atómico de pago + extensión de suscripción (evita race conditions)
CREATE OR REPLACE FUNCTION public.register_payment_atomic(
  p_subscription_id UUID,
  p_provider TEXT,
  p_provider_payment_id TEXT,
  p_amount NUMERIC,
  p_method TEXT,
  p_paid_at TIMESTAMPTZ,
  p_reference TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_recorded_by UUID DEFAULT NULL
)
RETURNS TABLE (
  status TEXT,
  payment_id UUID,
  period_end TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sub RECORD;
  v_payment_id UUID;
  v_start TIMESTAMPTZ;
  v_end TIMESTAMPTZ;
BEGIN
  SELECT id, organization_id, subscriptions.status, current_period_end
  INTO v_sub
  FROM public.subscriptions
  WHERE id = p_subscription_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Suscripción no encontrada';
  END IF;

  BEGIN
    INSERT INTO public.payments (
      organization_id,
      subscription_id,
      provider,
      provider_payment_id,
      amount,
      currency,
      status,
      method,
      reference,
      notes,
      recorded_by,
      paid_at
    )
    VALUES (
      v_sub.organization_id,
      v_sub.id,
      p_provider,
      p_provider_payment_id,
      p_amount,
      'USD',
      'completed',
      p_method,
      p_reference,
      p_notes,
      p_recorded_by,
      p_paid_at
    )
    RETURNING id INTO v_payment_id;
  EXCEPTION WHEN unique_violation THEN
    RETURN QUERY SELECT 'duplicate'::TEXT, NULL::UUID, NULL::TIMESTAMPTZ;
    RETURN;
  END;

  IF v_sub.status = 'active' AND v_sub.current_period_end IS NOT NULL AND v_sub.current_period_end > p_paid_at THEN
    v_start := v_sub.current_period_end;
  ELSE
    v_start := p_paid_at;
  END IF;

  v_end := v_start + INTERVAL '1 month';

  UPDATE public.subscriptions
  SET
    status = 'active',
    current_period_start = v_start,
    current_period_end = v_end,
    cancel_at_period_end = false
  WHERE id = v_sub.id;

  RETURN QUERY SELECT 'recorded'::TEXT, v_payment_id, v_end;
END;
$$;

REVOKE ALL ON FUNCTION public.register_payment_atomic(UUID, TEXT, TEXT, NUMERIC, TEXT, TIMESTAMPTZ, TEXT, TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.register_payment_atomic(UUID, TEXT, TEXT, NUMERIC, TEXT, TIMESTAMPTZ, TEXT, TEXT, UUID) TO service_role;

-- 2. Verificación y reserva atómica de cuota mensual de mensajes IA
CREATE OR REPLACE FUNCTION public.reserve_ai_quota(
  p_org_id UUID,
  p_assistant_id UUID,
  p_provider TEXT,
  p_model TEXT,
  p_usage_type TEXT DEFAULT 'chat'
)
RETURNS TABLE (
  allowed BOOLEAN,
  used INTEGER,
  limit_val INTEGER,
  reason TEXT,
  usage_id UUID
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_org_status TEXT;
  v_sub RECORD;
  v_used INTEGER;
  v_limit INTEGER;
  v_month_start TIMESTAMPTZ;
  v_grace INTERVAL;
  v_usage_id UUID;
BEGIN
  -- Serializa peticiones concurrentes de la misma organización
  PERFORM pg_advisory_xact_lock(hashtext(p_org_id::TEXT));

  SELECT o.status INTO v_org_status
  FROM public.organizations o
  WHERE o.id = p_org_id;

  SELECT s.status, s.current_period_end, p.message_limit
  INTO v_sub
  FROM public.subscriptions s
  JOIN public.plans p ON p.id = s.plan_id
  WHERE s.organization_id = p_org_id
  LIMIT 1;

  v_month_start := date_trunc('month', NOW() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';

  SELECT COUNT(*)::INTEGER INTO v_used
  FROM public.usage_records u
  WHERE u.organization_id = p_org_id
    AND u.created_at >= v_month_start;

  v_limit := COALESCE(v_sub.message_limit, 0);

  IF v_org_status IS DISTINCT FROM 'active' THEN
    RETURN QUERY SELECT false, v_used, v_limit, 'inactive_organization'::TEXT, NULL::UUID;
    RETURN;
  END IF;

  IF v_sub.status IS NULL THEN
    RETURN QUERY SELECT false, v_used, v_limit, 'no_subscription'::TEXT, NULL::UUID;
    RETURN;
  END IF;

  IF v_sub.status NOT IN ('active', 'trialing') THEN
    RETURN QUERY SELECT false, v_used, v_limit, 'inactive_subscription'::TEXT, NULL::UUID;
    RETURN;
  END IF;

  v_grace := CASE WHEN v_sub.status = 'active' THEN INTERVAL '3 days' ELSE INTERVAL '0 days' END;
  IF v_sub.current_period_end IS NOT NULL AND (v_sub.current_period_end + v_grace) < NOW() THEN
    RETURN QUERY SELECT false, v_used, v_limit, 'expired_subscription'::TEXT, NULL::UUID;
    RETURN;
  END IF;

  IF v_used >= v_limit THEN
    RETURN QUERY SELECT false, v_used, v_limit, 'limit_reached'::TEXT, NULL::UUID;
    RETURN;
  END IF;

  INSERT INTO public.usage_records (
    organization_id,
    assistant_id,
    provider,
    model,
    input_tokens,
    output_tokens,
    total_cost,
    usage_type
  )
  VALUES (
    p_org_id,
    p_assistant_id,
    p_provider,
    p_model,
    0,
    0,
    0,
    p_usage_type
  )
  RETURNING id INTO v_usage_id;

  RETURN QUERY SELECT true, v_used + 1, v_limit, NULL::TEXT, v_usage_id;
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_ai_quota(UUID, UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_ai_quota(UUID, UUID, TEXT, TEXT, TEXT) TO service_role;
