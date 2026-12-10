-- "Not for sale" catalogue items (prototype nosale): kept in the catalogue but never offered in the quote picker.
-- Additive: one boolean column; the three central controllers the prototype marks by default are set.
-- Apply BEFORE deploying the backend.

BEGIN;
SET LOCAL lock_timeout = '10s';

ALTER TABLE public.catalogue_items ADD COLUMN not_for_sale boolean NOT NULL DEFAULT false;
UPDATE public.catalogue_items SET not_for_sale = true WHERE upper(sku) IN ('DCM601A51', 'AT-50', 'AT-50A-J');

COMMIT;
