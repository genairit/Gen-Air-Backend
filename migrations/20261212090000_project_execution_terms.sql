-- Per-building execution stages (name, share of the price, work items) edited by a manager.
-- Additive: one new table; a building without a row keeps the default stages. Apply BEFORE deploying the backend.

BEGIN;
SET LOCAL lock_timeout = '10s';

CREATE TABLE public.project_execution_terms (
  project_id uuid PRIMARY KEY REFERENCES public.projects(id),
  stages     jsonb NOT NULL,
  updated_by uuid REFERENCES public.users(id),
  updated_at timestamptz(3) NOT NULL DEFAULT now()
);

ALTER TABLE public.project_execution_terms ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.project_execution_terms FROM PUBLIC;

COMMIT;
