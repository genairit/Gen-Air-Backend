-- Customer-facing free text on a quotation, printed on the PDF before the standard terms.
-- Additive: one column with a default, existing quotes get an empty note. Apply BEFORE deploying the backend.

BEGIN;
SET LOCAL lock_timeout = '10s';

ALTER TABLE public.quotations
  ADD COLUMN customer_note varchar(2000) NOT NULL DEFAULT '';

COMMIT;
