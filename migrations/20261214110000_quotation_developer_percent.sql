-- Developer percent on a quotation (prototype devPct): the developer takes X% of the FINAL price, so each line is
-- priced price / (1 - X%) (pipes become a fixed 150). Default 0 = no developer, so every existing quote prices as before.
-- Additive: one column with a default; the quantity check is relaxed (never tightened). Apply BEFORE deploying the backend.

BEGIN;
SET LOCAL lock_timeout = '10s';

ALTER TABLE public.quotations
  ADD COLUMN developer_percent numeric(7,4) NOT NULL DEFAULT 0
  CONSTRAINT chk_quotations_developer_percent CHECK (developer_percent >= 0 AND developer_percent < 100);

-- A negative quantity is a standard-equipment credit line (priced at 50%): relax the quantity check to finite numbers.
ALTER TABLE public.quotation_items DROP CONSTRAINT chk_item_quantity;
ALTER TABLE public.quotation_items
  ADD CONSTRAINT chk_item_quantity CHECK (quantity > '-Infinity'::numeric AND quantity < 'Infinity'::numeric);

COMMIT;
