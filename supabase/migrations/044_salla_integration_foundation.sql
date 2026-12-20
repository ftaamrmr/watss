-- Tenant-scoped Salla OAuth, webhook deduplication and initial sync data.
BEGIN;

CREATE TABLE IF NOT EXISTS public.salla_connections (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  account_id uuid NOT NULL UNIQUE REFERENCES public.accounts(id) ON DELETE CASCADE,
  merchant_id text NOT NULL UNIQUE,
  store_name text,
  status text NOT NULL DEFAULT 'connected'
    CHECK (status IN ('connected', 'disconnected', 'uninstalled', 'reauthorization_required')),
  access_token_encrypted text,
  refresh_token_encrypted text,
  token_expires_at timestamptz,
  granted_scopes text[] NOT NULL DEFAULT '{}',
  connected_at timestamptz NOT NULL DEFAULT now(),
  last_sync_at timestamptz,
  refresh_locked_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.salla_connections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.salla_connections FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.salla_connections TO service_role;

CREATE TABLE IF NOT EXISTS public.salla_oauth_states (
  state_hash text PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.salla_oauth_states ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.salla_oauth_states FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.salla_oauth_states TO service_role;

CREATE TABLE IF NOT EXISTS public.salla_webhook_events (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  event_hash text NOT NULL UNIQUE,
  merchant_id text NOT NULL,
  event_type text NOT NULL,
  status text NOT NULL DEFAULT 'received'
    CHECK (status IN ('received', 'processing', 'processed', 'failed')),
  attempts integer NOT NULL DEFAULT 0,
  last_error text,
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz
);
CREATE INDEX IF NOT EXISTS salla_webhook_events_retry_idx
  ON public.salla_webhook_events(received_at)
  WHERE status IN ('received', 'failed');
ALTER TABLE public.salla_webhook_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.salla_webhook_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.salla_webhook_events TO service_role;

CREATE TABLE IF NOT EXISTS public.salla_sync_runs (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  merchant_id text NOT NULL,
  status text NOT NULL CHECK (status IN ('running', 'completed', 'failed')),
  synced_products integer NOT NULL DEFAULT 0,
  synced_customers integer NOT NULL DEFAULT 0,
  synced_orders integer NOT NULL DEFAULT 0,
  error_message text,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
CREATE INDEX IF NOT EXISTS salla_sync_runs_account_idx
  ON public.salla_sync_runs(account_id, started_at DESC);
ALTER TABLE public.salla_sync_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY salla_sync_runs_member_read ON public.salla_sync_runs
  FOR SELECT TO authenticated USING (public.is_account_member(account_id));
REVOKE INSERT, UPDATE, DELETE ON public.salla_sync_runs FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.salla_sync_runs TO service_role;

CREATE TABLE IF NOT EXISTS public.salla_sync_records (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  merchant_id text NOT NULL,
  entity_type text NOT NULL CHECK (entity_type IN ('product', 'customer', 'order')),
  external_id text NOT NULL,
  data jsonb NOT NULL,
  source_updated_at timestamptz,
  deleted_at timestamptz,
  synced_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (account_id, merchant_id, entity_type, external_id)
);
CREATE INDEX IF NOT EXISTS salla_sync_records_entity_idx
  ON public.salla_sync_records(account_id, entity_type, synced_at DESC);
ALTER TABLE public.salla_sync_records ENABLE ROW LEVEL SECURITY;
CREATE POLICY salla_sync_records_member_read ON public.salla_sync_records
  FOR SELECT TO authenticated USING (public.is_account_member(account_id));
REVOKE INSERT, UPDATE, DELETE ON public.salla_sync_records FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.salla_sync_records TO service_role;

CREATE OR REPLACE FUNCTION public.claim_salla_webhook_event(
  p_event_hash text,
  p_merchant_id text,
  p_event_type text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_id uuid;
  v_status text;
  v_received_at timestamptz;
BEGIN
  INSERT INTO public.salla_webhook_events(event_hash, merchant_id, event_type, status, attempts)
  VALUES (p_event_hash, p_merchant_id, p_event_type, 'processing', 1)
  ON CONFLICT (event_hash) DO NOTHING
  RETURNING id INTO v_id;
  IF v_id IS NOT NULL THEN
    RETURN jsonb_build_object('event_id', v_id, 'claimed', true, 'duplicate', false);
  END IF;

  SELECT id, status, received_at INTO v_id, v_status, v_received_at
  FROM public.salla_webhook_events
  WHERE event_hash = p_event_hash
  FOR UPDATE;
  IF v_status = 'processed' THEN
    RETURN jsonb_build_object('event_id', v_id, 'claimed', false, 'duplicate', true, 'status', v_status);
  END IF;
  IF v_status = 'processing' AND v_received_at > now() - interval '10 minutes' THEN
    RETURN jsonb_build_object('event_id', v_id, 'claimed', false, 'duplicate', true, 'status', v_status);
  END IF;

  UPDATE public.salla_webhook_events
  SET status = 'processing',
      attempts = attempts + 1,
      received_at = now(),
      last_error = NULL
  WHERE id = v_id;
  RETURN jsonb_build_object('event_id', v_id, 'claimed', true, 'duplicate', true, 'status', 'processing');
END;
$$;
REVOKE ALL ON FUNCTION public.claim_salla_webhook_event(text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_salla_webhook_event(text, text, text) TO service_role;

COMMIT;
