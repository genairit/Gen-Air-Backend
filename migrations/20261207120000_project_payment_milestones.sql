-- Collection milestones (שלבי גבייה) of a building: the stages of its payment terms with a percentage
-- of the developer order total and whether the stage was reached. Additive: one new table, no row changes.
-- Apply BEFORE deploying the backend.

BEGIN;
SET LOCAL lock_timeout = '10s';

CREATE TABLE public.project_payment_milestones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id),
  position integer NOT NULL CHECK (position > 0),
  percent numeric NOT NULL CHECK (percent >= 0 AND percent <= 100 AND scale(percent) <= 2),
  label varchar(100) NOT NULL,
  is_reached boolean NOT NULL DEFAULT false,
  created_at timestamptz(3) NOT NULL DEFAULT now(),
  updated_at timestamptz(3) NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uq_project_payment_milestones_position ON public.project_payment_milestones (project_id, position);

ALTER TABLE public.project_payment_milestones ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.project_payment_milestones FROM PUBLIC, anon, authenticated;

COMMIT;
