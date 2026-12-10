-- Purpose: per-item change log of the catalogue (prototype catx.log): who created / edited an item and what changed.
-- Date: 2026-12-17. Additive: one new table. Apply BEFORE deploying the backend.

BEGIN;
SET LOCAL lock_timeout = '10s';

CREATE TABLE catalogue_item_changes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  catalogue_item_id uuid NOT NULL REFERENCES catalogue_items(id) ON DELETE CASCADE,
  sku varchar(200) NOT NULL,
  actor_id uuid REFERENCES users(id) ON DELETE SET NULL,
  action varchar(10) NOT NULL CHECK (action IN ('create', 'update')),
  changes jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_catalogue_item_changes_created ON catalogue_item_changes (created_at DESC);
CREATE INDEX idx_catalogue_item_changes_item ON catalogue_item_changes (catalogue_item_id, created_at DESC);

COMMIT;
