-- Building questionnaire: fixed answers per building project, shown on every apartment of the building.
-- Additive: a new table, nothing existing changes. Apply BEFORE deploying the backend.

BEGIN;
SET LOCAL lock_timeout = '10s';

CREATE TABLE public.project_questionnaires (
  project_id uuid PRIMARY KEY REFERENCES public.projects(id),
  answers    jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(answers) = 'object'),
  updated_by uuid REFERENCES public.users(id),
  updated_at timestamptz(3) NOT NULL DEFAULT now()
);

COMMIT;
