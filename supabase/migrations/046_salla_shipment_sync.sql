BEGIN;

ALTER TABLE public.salla_sync_records
  DROP CONSTRAINT salla_sync_records_entity_type_check;
ALTER TABLE public.salla_sync_records
  ADD CONSTRAINT salla_sync_records_entity_type_check
  CHECK (entity_type IN ('product', 'customer', 'order', 'shipment', 'abandoned_cart'));

ALTER TABLE public.salla_sync_runs
  ADD COLUMN synced_shipments integer NOT NULL DEFAULT 0;

COMMIT;
