-- The customer's default sale / payment terms (prototype clientSale): a new quote for the customer starts with it.
-- Additive: one nullable column; same eleven values as quotations.sale_type. Apply BEFORE deploying the backend.

BEGIN;
SET LOCAL lock_timeout = '10s';

ALTER TABLE public.customers ADD COLUMN sale_type varchar(20);
ALTER TABLE public.customers
  ADD CONSTRAINT chk_customers_sale_type
  CHECK (sale_type IS NULL OR sale_type IN ('private', 'large', 'contractor', 'monthly', 'institution', 'design',
    'service', 'heating', 'commercial', 'building', 'buildingLarge'));

COMMIT;
