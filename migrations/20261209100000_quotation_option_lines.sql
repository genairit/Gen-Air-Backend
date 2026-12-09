-- Option lines (שורת אופציה): a quote line with quantity 0 and a price shows the unit price in the offer
-- and is left out of the totals. Relaxes the quantity check from > 0 to >= 0. Apply BEFORE deploying the backend.

BEGIN;
SET LOCAL lock_timeout = '10s';

ALTER TABLE public.quotation_items DROP CONSTRAINT chk_item_quantity;
ALTER TABLE public.quotation_items
  ADD CONSTRAINT chk_item_quantity CHECK (quantity >= 0 AND quantity < 'Infinity'::numeric);

COMMIT;
