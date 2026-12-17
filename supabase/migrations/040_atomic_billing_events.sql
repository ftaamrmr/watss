-- Journal and subscription transition in one transaction. No payment
-- provider is enabled by this migration. A provider adapter must verify
-- signatures, amounts, plan mapping, and the authoritative billing period.
BEGIN;
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS last_provider_event_at timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS idx_subscriptions_provider_link_unique
  ON subscriptions(provider, provider_subscription_id)
  WHERE provider IS NOT NULL AND provider_subscription_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.apply_verified_billing_event(
  p_provider text, p_event_id text, p_event_type text, p_account_id uuid,
  p_provider_subscription_id text, p_payload_hash text,
  p_occurred_at timestamptz, p_period_start timestamptz, p_period_end timestamptz
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_event_id uuid;
  v_sub subscriptions;
  v_status text;
BEGIN
  IF NULLIF(p_provider,'') IS NULL OR NULLIF(p_event_id,'') IS NULL THEN
    RAISE EXCEPTION 'missing billing event identity';
  END IF;
  INSERT INTO billing_events (provider, event_id, event_type, payload_hash, status)
    VALUES (p_provider, p_event_id, p_event_type, p_payload_hash, 'ignored')
    ON CONFLICT (provider, event_id) DO NOTHING RETURNING id INTO v_event_id;
  IF v_event_id IS NULL THEN RETURN 'duplicate'; END IF;

  v_status := CASE p_event_type
    WHEN 'payment.succeeded' THEN 'active'
    WHEN 'subscription.activated' THEN 'active'
    WHEN 'payment.failed' THEN 'past_due'
    WHEN 'subscription.past_due' THEN 'past_due'
    WHEN 'subscription.cancelled' THEN 'cancelled'
    ELSE NULL END;
  IF v_status IS NULL THEN RETURN 'ignored'; END IF;
  IF NULLIF(p_provider_subscription_id,'') IS NULL OR p_occurred_at IS NULL THEN
    RAISE EXCEPTION 'missing verified subscription event metadata';
  END IF;

  SELECT * INTO v_sub FROM subscriptions
    WHERE provider = p_provider AND provider_subscription_id = p_provider_subscription_id
    FOR UPDATE;
  IF NOT FOUND OR (p_account_id IS NOT NULL AND p_account_id <> v_sub.account_id) THEN
    RAISE EXCEPTION 'billing event not bound to matching subscription';
  END IF;
  UPDATE billing_events SET account_id = v_sub.account_id WHERE id = v_event_id;
  IF v_sub.status IN ('cancelled','suspended')
     OR (v_sub.last_provider_event_at IS NOT NULL AND p_occurred_at <= v_sub.last_provider_event_at) THEN
    RETURN 'ignored';
  END IF;
  IF v_status = 'active' AND (p_period_start IS NULL OR p_period_end IS NULL
     OR p_period_end <= p_period_start OR p_period_end <= NOW()) THEN
    RAISE EXCEPTION 'invalid verified billing period';
  END IF;
  UPDATE subscriptions SET
    status = v_status,
    current_period_start = CASE WHEN v_status = 'active' THEN p_period_start ELSE current_period_start END,
    current_period_end = CASE WHEN v_status = 'active' THEN p_period_end ELSE current_period_end END,
    cancelled_at = CASE WHEN v_status = 'cancelled' THEN NOW() ELSE cancelled_at END,
    last_provider_event_at = p_occurred_at
    WHERE id = v_sub.id AND account_id = v_sub.account_id;
  UPDATE billing_events SET status = 'processed', processed_at = NOW() WHERE id = v_event_id;
  RETURN 'processed';
END;
$$;
REVOKE ALL ON FUNCTION public.apply_verified_billing_event(text,text,text,uuid,text,text,timestamptz,timestamptz,timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_verified_billing_event(text,text,text,uuid,text,text,timestamptz,timestamptz,timestamptz) TO service_role;
COMMIT;
