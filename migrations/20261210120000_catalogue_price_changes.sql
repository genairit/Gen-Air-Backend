-- Purpose: change log of bulk catalogue price changes (percent change by filter) with one-step undo.
-- Date: 2026-12-10

CREATE TABLE catalogue_price_changes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES users(id) ON DELETE RESTRICT,
  percent numeric(6,2) NOT NULL CHECK (percent <> 0 AND abs(percent) <= 80),
  rounding varchar(10) NOT NULL CHECK (rounding IN ('shekel', 'ten', 'none')),
  filters jsonb NOT NULL,
  summary varchar(500) NOT NULL,
  item_count integer NOT NULL CHECK (item_count > 0),
  previous_prices jsonb NOT NULL,
  new_prices jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  undone_at timestamptz,
  undone_by_id uuid REFERENCES users(id) ON DELETE RESTRICT
);

CREATE INDEX idx_catalogue_price_changes_created ON catalogue_price_changes (created_at DESC);
