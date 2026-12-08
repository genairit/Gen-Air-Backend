-- Developer credit (זיכוי יזם): a quote line built from the catalogue item REFUND may carry a negative price.
-- Relaxes chk_item_price to allow a negative price only for sku REFUND and seeds that catalogue item.
-- Apply BEFORE deploying the backend.

BEGIN;
SET LOCAL lock_timeout = '10s';

ALTER TABLE public.quotation_items DROP CONSTRAINT chk_item_price;
ALTER TABLE public.quotation_items
  ADD CONSTRAINT chk_item_price CHECK (
    (quoted_price >= 0 OR sku = 'REFUND')
    AND quoted_price < 'Infinity'::numeric
    AND quoted_price > '-Infinity'::numeric
  );

INSERT INTO public.catalogue_items
  (sku, description, unit, price, brand, equipment_role, equipment_types, status, preference,
   includes_remote, includes_thermostat)
SELECT 'REFUND', 'זיכוי מערכת מיזוג אוויר מקורית מהיזם', 'יח׳', 0, '', 'other', '[]'::jsonb, 'active', '',
       false, false
 WHERE NOT EXISTS (
   SELECT 1 FROM public.catalogue_items WHERE sku = 'REFUND' AND status = 'active' AND deleted_at IS NULL
 );

COMMIT;
