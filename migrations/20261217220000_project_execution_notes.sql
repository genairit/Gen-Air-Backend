-- Execution note and interior pipe metres of an apartment (prototype execNote / pipeIn). Additive: one new table.
-- Apply BEFORE deploying the backend.

BEGIN;
SET LOCAL lock_timeout = '10s';

CREATE TABLE public.project_execution_notes (
  project_id uuid PRIMARY KEY REFERENCES public.projects(id),
  note       varchar(1000),
  pipe_in    varchar(30),
  updated_by uuid REFERENCES public.users(id),
  updated_at timestamptz(3) NOT NULL DEFAULT now()
);

ALTER TABLE public.project_execution_notes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.project_execution_notes FROM PUBLIC;

COMMIT;
