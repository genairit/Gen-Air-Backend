BEGIN;
SET LOCAL lock_timeout = '10s';

-- Customers may be created without a tax ID. Existing rows keep their value.
-- The 9-digit CHECK and the partial unique index uq_customers_tax_id stay in
-- place: both ignore NULL, so any number of customers may have no tax ID.
ALTER TABLE public.customers ALTER COLUMN tax_id DROP NOT NULL;

COMMIT;
