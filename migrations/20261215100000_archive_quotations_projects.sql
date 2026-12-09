-- Archive (prototype `archived`): a quotation or a top-level project can be moved out of the working lists
-- without deleting it. Archived quotations are read-only; both stay searchable and can be restored.
-- Additive: one nullable column on each table. Apply BEFORE deploying the backend.

BEGIN;
SET LOCAL lock_timeout = '10s';

ALTER TABLE public.quotations ADD COLUMN archived_at timestamptz;
ALTER TABLE public.projects ADD COLUMN archived_at timestamptz;

COMMIT;
