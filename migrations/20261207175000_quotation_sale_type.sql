-- Quotations get the prototype's sale type (11 values: private, large, contractor, monthly, institution, design,
-- service, heating, commercial, building, buildingLarge). It chooses the payment-terms paragraph printed on the
-- document. It sits next to payment_terms / payment_schedule, which keep their meaning; no existing value is changed.
-- Additive: one nullable column. Apply BEFORE deploying the backend.

BEGIN;
SET LOCAL lock_timeout = '10s';

ALTER TABLE public.quotations ADD COLUMN sale_type varchar(20);
ALTER TABLE public.quotations
  ADD CONSTRAINT chk_quotations_sale_type
  CHECK (sale_type IS NULL OR sale_type IN
    ('private', 'large', 'contractor', 'monthly', 'institution', 'design', 'service', 'heating', 'commercial', 'building', 'buildingLarge'));

COMMIT;
