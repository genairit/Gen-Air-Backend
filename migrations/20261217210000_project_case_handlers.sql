-- Case handler ("מטפל/ת בתיק") and billing person of a project (prototype case drawer, A6 / D1 / D2).
-- Additive: two nullable user references. An apartment without its own handler uses its building's.
-- Apply BEFORE deploying the backend.

BEGIN;
SET LOCAL lock_timeout = '10s';

ALTER TABLE public.projects ADD COLUMN case_handler_id uuid REFERENCES public.users (id) ON DELETE SET NULL;
ALTER TABLE public.projects ADD COLUMN billing_handler_id uuid REFERENCES public.users (id) ON DELETE SET NULL;

COMMIT;
