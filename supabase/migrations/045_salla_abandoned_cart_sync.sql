BEGIN;

ALTER TABLE public.salla_sync_records
  DROP CONSTRAINT IF EXISTS salla_sync_records_entity_type_check;
ALTER TABLE public.salla_sync_records
  ADD CONSTRAINT salla_sync_records_entity_type_check
  CHECK (entity_type IN ('product', 'customer', 'order', 'abandoned_cart'));

ALTER TABLE public.salla_sync_runs
  ADD COLUMN IF NOT EXISTS synced_abandoned_carts integer NOT NULL DEFAULT 0;

COMMIT;
