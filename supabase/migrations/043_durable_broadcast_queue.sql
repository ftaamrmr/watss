-- Durable, tenant-scoped campaign delivery queue. PostgreSQL is the
-- queue backend so delivery survives web-process restarts and does not
-- require a Redis service or a browser tab.
BEGIN;

ALTER TABLE public.broadcast_recipients
  ADD COLUMN IF NOT EXISTS template_params jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS template_message_params jsonb;
ALTER TABLE public.contacts
  ADD COLUMN IF NOT EXISTS whatsapp_marketing_consent_at timestamptz,
  ADD COLUMN IF NOT EXISTS whatsapp_marketing_consent_source text,
  ADD COLUMN IF NOT EXISTS whatsapp_opted_out_at timestamptz;

CREATE UNIQUE INDEX IF NOT EXISTS broadcasts_id_account_unique
  ON public.broadcasts(id, account_id);
ALTER TABLE public.broadcast_recipients
  ADD COLUMN IF NOT EXISTS account_id uuid REFERENCES public.accounts(id) ON DELETE CASCADE;
UPDATE public.broadcast_recipients AS recipients
SET account_id = broadcasts.account_id
FROM public.broadcasts
WHERE recipients.broadcast_id = broadcasts.id
  AND recipients.account_id IS NULL;
ALTER TABLE public.broadcast_recipients
  ALTER COLUMN account_id SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS broadcast_recipients_id_campaign_account_unique
  ON public.broadcast_recipients(id, broadcast_id, account_id);
ALTER TABLE public.broadcast_recipients
  ADD CONSTRAINT broadcast_recipients_contact_tenant_fk
  FOREIGN KEY (contact_id, account_id)
  REFERENCES public.contacts(id, account_id);

CREATE TABLE IF NOT EXISTS public.broadcast_delivery_jobs (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  broadcast_id uuid NOT NULL REFERENCES public.broadcasts(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'processing', 'completed', 'dead')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts integer NOT NULL DEFAULT 5 CHECK (max_attempts BETWEEN 1 AND 20),
  run_at timestamptz NOT NULL DEFAULT now(),
  locked_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT broadcast_delivery_job_tenant_fk
    FOREIGN KEY (broadcast_id, account_id)
    REFERENCES public.broadcasts(id, account_id) ON DELETE CASCADE,
  CONSTRAINT broadcast_delivery_job_recipient_tenant_fk
    FOREIGN KEY (recipient_id, broadcast_id, account_id)
    REFERENCES public.broadcast_recipients(id, broadcast_id, account_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS broadcast_delivery_jobs_due_idx
  ON public.broadcast_delivery_jobs(run_at, created_at)
  WHERE status = 'queued';
CREATE INDEX IF NOT EXISTS broadcast_delivery_jobs_recovery_idx
  ON public.broadcast_delivery_jobs(locked_at)
  WHERE status = 'processing';

ALTER TABLE public.broadcast_delivery_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.broadcast_delivery_jobs FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.broadcast_delivery_jobs TO service_role;

CREATE OR REPLACE FUNCTION public.claim_broadcast_delivery_jobs(
  p_limit integer DEFAULT 20,
  p_lock_timeout_seconds integer DEFAULT 300
) RETURNS SETOF public.broadcast_delivery_jobs
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_limit < 1 OR p_limit > 100 OR p_lock_timeout_seconds < 30 THEN
    RAISE EXCEPTION 'invalid queue claim parameters' USING ERRCODE = '22023';
  END IF;

  UPDATE public.broadcast_delivery_jobs
  SET status = CASE WHEN attempts >= max_attempts THEN 'dead' ELSE 'queued' END,
      run_at = CASE WHEN attempts >= max_attempts THEN run_at ELSE now() END,
      locked_at = NULL,
      updated_at = now()
  WHERE status = 'processing'
    AND locked_at < now() - make_interval(secs => p_lock_timeout_seconds);

  RETURN QUERY
  WITH due AS (
    SELECT id
    FROM public.broadcast_delivery_jobs
    WHERE status = 'queued' AND run_at <= now()
    ORDER BY run_at, created_at
    FOR UPDATE SKIP LOCKED
    LIMIT p_limit
  )
  UPDATE public.broadcast_delivery_jobs AS jobs
  SET status = 'processing',
      attempts = jobs.attempts + 1,
      locked_at = now(),
      updated_at = now()
  FROM due
  WHERE jobs.id = due.id
  RETURNING jobs.*;
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_broadcast_delivery_job(p_job_id uuid)
RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  WITH completed AS (
    UPDATE public.broadcast_delivery_jobs
    SET status = 'completed', locked_at = NULL, last_error = NULL, updated_at = now()
    WHERE id = p_job_id AND status = 'processing'
    RETURNING 1
  )
  SELECT EXISTS (SELECT 1 FROM completed);
$$;

CREATE OR REPLACE FUNCTION public.fail_broadcast_delivery_job(
  p_job_id uuid,
  p_error text,
  p_permanent boolean DEFAULT false
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_status text;
  v_recipient_id uuid;
BEGIN
  UPDATE public.broadcast_delivery_jobs
  SET status = CASE WHEN p_permanent OR attempts >= max_attempts THEN 'dead' ELSE 'queued' END,
      run_at = CASE WHEN p_permanent OR attempts >= max_attempts THEN run_at
        ELSE now() + make_interval(secs => least(
          3600::double precision,
          15::double precision * power(2::double precision, least(attempts - 1, 8))
        )) END,
      locked_at = NULL,
      last_error = left(COALESCE(p_error, 'Unknown delivery error'), 1000),
      updated_at = now()
  WHERE id = p_job_id AND status = 'processing'
  RETURNING status, recipient_id INTO v_status, v_recipient_id;
  IF v_status = 'dead' THEN
    UPDATE public.broadcast_recipients
    SET status = 'failed',
        error_message = left(COALESCE(p_error, 'Delivery job moved to dead-letter queue'), 1000)
    WHERE id = v_recipient_id AND status = 'pending';
  END IF;
  RETURN v_status;
END;
$$;

CREATE OR REPLACE FUNCTION public.reserve_broadcast_usage(
  target_account_id uuid,
  recipient_count bigint
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_ent jsonb;
  v_broadcast jsonb;
  v_messages jsonb;
  v_start date := date_trunc('month', now() AT TIME ZONE 'UTC')::date;
BEGIN
  IF recipient_count IS NULL OR recipient_count < 1 OR recipient_count > 1000 THEN
    RAISE EXCEPTION 'invalid broadcast recipient count' USING ERRCODE = '22023';
  END IF;

  v_ent := public.get_entitlements(target_account_id);
  IF COALESCE(v_ent->>'status', 'none') NOT IN ('trialing', 'active', 'past_due') THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'status', COALESCE(v_ent->>'status', 'none'),
      'resource', 'subscription'
    );
  END IF;

  v_broadcast := public.check_and_increment_usage(
    target_account_id, 'broadcasts', 'broadcasts_per_month', 1
  );
  IF NOT COALESCE((v_broadcast->>'allowed')::boolean, false) THEN
    RETURN v_broadcast || jsonb_build_object('resource', 'broadcasts_per_month');
  END IF;

  v_messages := public.check_and_increment_usage(
    target_account_id, 'messages', 'monthly_messages', recipient_count
  );
  IF NOT COALESCE((v_messages->>'allowed')::boolean, false) THEN
    UPDATE public.usage_counters
    SET used = greatest(0, used - 1), updated_at = now()
    WHERE account_id = target_account_id
      AND metric = 'broadcasts'
      AND period_start = v_start;
    RETURN v_messages || jsonb_build_object('resource', 'monthly_messages');
  END IF;

  RETURN jsonb_build_object(
    'allowed', true,
    'broadcasts_used', v_broadcast->'used',
    'messages_used', v_messages->'used'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.claim_broadcast_delivery_jobs(integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.complete_broadcast_delivery_job(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fail_broadcast_delivery_job(uuid, text, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reserve_broadcast_usage(uuid, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_broadcast_delivery_jobs(integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.complete_broadcast_delivery_job(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.fail_broadcast_delivery_job(uuid, text, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.reserve_broadcast_usage(uuid, bigint) TO service_role;

COMMIT;
