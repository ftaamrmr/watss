-- 038_saas_security_hardening.sql
-- Additive migration for existing installations. Apply only with matching app release.
BEGIN;

-- PostgreSQL grants EXECUTE to PUBLIC by default. Explicitly revoke both
-- inherited and direct Supabase API-role grants for server-only RPCs.
REVOKE ALL ON FUNCTION public.check_and_increment_usage(uuid,text,text,bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_and_increment_usage(uuid,text,text,bigint) TO service_role;
REVOKE ALL ON FUNCTION public.refresh_subscription_statuses() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refresh_subscription_statuses() TO service_role;
REVOKE ALL ON FUNCTION public.create_trial_subscription(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_trial_subscription(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.claim_ai_reply_slot(uuid,integer) FROM PUBLIC, anon, authenticated;

-- These read RPCs retain the membership checks from migration 036.
REVOKE ALL ON FUNCTION public.get_entitlements(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_entitlements(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.check_plan_limit(uuid,text,bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_plan_limit(uuid,text,bigint) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.match_ai_knowledge_fts(uuid,text,integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.match_ai_knowledge_semantic(uuid,text,integer) FROM PUBLIC, anon;

-- A fresh trial is a one-time account bootstrap, not a way to renew an
-- expired subscription. Serialize creation for the same account.
CREATE OR REPLACE FUNCTION public.create_trial_subscription(target_account_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_plan plans;
  v_id uuid;
BEGIN
  PERFORM 1 FROM accounts WHERE id = target_account_id FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF EXISTS (SELECT 1 FROM subscriptions WHERE account_id = target_account_id) THEN
    RETURN NULL;
  END IF;
  SELECT * INTO v_plan FROM plans WHERE is_active ORDER BY is_default DESC, sort_order ASC LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  INSERT INTO subscriptions (account_id, plan_id, status, billing_cycle, currency,
    trial_started_at, trial_ends_at, current_period_start, current_period_end)
  VALUES (target_account_id, v_plan.id, 'trialing', 'monthly', v_plan.currency,
    NOW(), NOW() + make_interval(days => v_plan.trial_days),
    NOW(), NOW() + make_interval(days => v_plan.trial_days))
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.create_trial_subscription(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_trial_subscription(uuid) TO service_role;

-- Replace the old unscoped bot claim with an account-scoped atomic
-- operation. Assigned/disabled threads cannot claim a reply.
CREATE OR REPLACE FUNCTION public.claim_ai_reply_slot(
  target_account_id uuid, conversation_id uuid, max_replies integer
) RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  WITH claimed AS (
    UPDATE conversations
    SET ai_reply_count = ai_reply_count + 1
    WHERE id = conversation_id AND account_id = target_account_id
      AND assigned_agent_id IS NULL AND NOT ai_autoreply_disabled
      AND max_replies BETWEEN 1 AND 20 AND ai_reply_count < max_replies
    RETURNING 1
  ) SELECT EXISTS (SELECT 1 FROM claimed);
$$;
REVOKE ALL ON FUNCTION public.claim_ai_reply_slot(uuid,uuid,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_ai_reply_slot(uuid,uuid,integer) TO service_role;

CREATE OR REPLACE FUNCTION public.check_and_increment_usage(
  target_account_id uuid, target_metric text, limit_key text, amount bigint DEFAULT 1
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_start date := date_trunc('month', NOW() AT TIME ZONE 'UTC')::date;
  v_end date := (v_start + interval '1 month')::date;
  v_limit bigint;
  v_used bigint;
  v_ent jsonb;
  v_expected_key text;
BEGIN
  v_expected_key := CASE target_metric
    WHEN 'messages' THEN 'monthly_messages'
    WHEN 'api_requests' THEN 'api_requests_per_month'
    WHEN 'ai_requests' THEN 'ai_requests_per_month'
    WHEN 'broadcasts' THEN 'broadcasts_per_month'
    ELSE NULL END;
  IF amount IS NULL OR amount <= 0 OR v_expected_key IS NULL
     OR limit_key IS DISTINCT FROM v_expected_key THEN
    RAISE EXCEPTION 'invalid usage meter arguments' USING ERRCODE = '22023';
  END IF;
  v_ent := get_entitlements(target_account_id);
  v_limit := COALESCE((v_ent->'limits'->>limit_key)::bigint,
    CASE WHEN target_metric = 'api_requests' THEN -1 ELSE 0 END);
  -- AI and outbound campaign execution must not run on an inactive
  -- subscription. Inbound and API-read bookkeeping stays available.
  IF target_metric IN ('ai_requests','broadcasts')
     AND COALESCE(v_ent->>'status','none') NOT IN ('trialing','active','past_due') THEN
    RETURN jsonb_build_object('allowed', false, 'used', 0, 'limit', 0);
  END IF;
  IF target_metric = 'ai_requests'
     AND COALESCE((v_ent->'features'->>'ai_replies')::boolean, false) IS NOT TRUE THEN
    RETURN jsonb_build_object('allowed', false, 'used', 0, 'limit', 0);
  END IF;
  INSERT INTO usage_counters (account_id, metric, period_start, period_end, used)
    VALUES (target_account_id, target_metric, v_start, v_end, 0)
    ON CONFLICT (account_id, metric, period_start) DO NOTHING;
  SELECT used INTO v_used FROM usage_counters
    WHERE account_id = target_account_id AND metric = target_metric AND period_start = v_start
    FOR UPDATE;
  IF v_limit >= 0 AND (amount > v_limit OR v_used > v_limit - amount) THEN
    RETURN jsonb_build_object('allowed', false, 'used', v_used, 'limit', v_limit);
  END IF;
  UPDATE usage_counters SET used = used + amount, updated_at = NOW()
    WHERE account_id = target_account_id AND metric = target_metric AND period_start = v_start
    RETURNING used INTO v_used;
  RETURN jsonb_build_object('allowed', true, 'used', v_used, 'limit', v_limit);
END;
$$;
REVOKE ALL ON FUNCTION public.check_and_increment_usage(uuid,text,text,bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_and_increment_usage(uuid,text,text,bigint) TO service_role;

-- Existing configuration schema supports only one number per workspace.
-- Keep published limits consistent without changing prices.
UPDATE plans SET limits = jsonb_set(limits, '{whatsapp_accounts}', '1'::jsonb, true)
  WHERE limits->'whatsapp_accounts' IS DISTINCT FROM '1'::jsonb;
ALTER TABLE plans ALTER COLUMN limits SET DEFAULT '{"whatsapp_accounts":1}'::jsonb;
ALTER TABLE plans DROP CONSTRAINT IF EXISTS plans_single_whatsapp_until_multi_number;
ALTER TABLE plans ADD CONSTRAINT plans_single_whatsapp_until_multi_number
  CHECK (COALESCE(limits->'whatsapp_accounts' = '1'::jsonb, false));

COMMIT;
