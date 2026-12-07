-- Customers get the prototype's five client kinds (פרטי / יזם / קבלן / אדריכל / מוסד) in a new nullable
-- column. customer_type (company / private_client / institution) is shared with project types and stays.
-- Backfill: private_client -> private, institution -> institution; company stays NULL because a company can be
-- a developer, contractor or architect and only a person can say which. Additive. Apply BEFORE deploying the backend.

BEGIN;
SET LOCAL lock_timeout = '10s';

ALTER TABLE public.customers ADD COLUMN client_kind varchar(20);
ALTER TABLE public.customers
  ADD CONSTRAINT chk_customers_client_kind
  CHECK (client_kind IS NULL OR client_kind IN ('private', 'developer', 'contractor', 'architect', 'institution'));

UPDATE public.customers SET client_kind = 'private' WHERE customer_type = 'private_client';
UPDATE public.customers SET client_kind = 'institution' WHERE customer_type = 'institution';

COMMIT;
