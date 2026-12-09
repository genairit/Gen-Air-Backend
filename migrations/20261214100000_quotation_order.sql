-- A quotation can be turned into an execution order (prototype qOrder): a copy of the document with kind 'order',
-- remembering the quote it came from and when. The billing department's "new order" notice is stamped on the
-- order (who saw it, when). Existing rows are all quotes.
-- Additive: new columns with defaults / nullable. Apply BEFORE deploying the backend.

BEGIN;
SET LOCAL lock_timeout = '10s';

ALTER TABLE public.quotations
  ADD COLUMN kind varchar(10) NOT NULL DEFAULT 'quote',
  ADD COLUMN from_quotation_id uuid REFERENCES public.quotations(id),
  ADD COLUMN ordered_at timestamptz,
  ADD COLUMN billing_notified_at timestamptz,
  ADD COLUMN billing_seen_by uuid REFERENCES public.users(id),
  ADD COLUMN billing_seen_at timestamptz;
ALTER TABLE public.quotations
  ADD CONSTRAINT chk_quotations_kind CHECK (kind IN ('quote', 'order'));
CREATE INDEX idx_quotations_from_quotation ON public.quotations(from_quotation_id) WHERE from_quotation_id IS NOT NULL;

COMMIT;
