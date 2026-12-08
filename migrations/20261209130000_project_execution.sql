-- Execution matrix: per-apartment checklist of work items and the team that may tick them.
-- Additive: two new tables, nothing existing changes. Apply BEFORE deploying the backend.

BEGIN;
SET LOCAL lock_timeout = '10s';

CREATE TABLE public.project_execution_marks (
  project_id uuid NOT NULL REFERENCES public.projects(id),
  item_key   varchar(20) NOT NULL,
  state      varchar(10) NOT NULL CHECK (state IN ('done', 'na')),
  marked_by  uuid REFERENCES public.users(id),
  marked_at  timestamptz(3) NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, item_key)
);

CREATE TABLE public.project_execution_team (
  project_id uuid NOT NULL REFERENCES public.projects(id),
  user_id    uuid NOT NULL REFERENCES public.users(id),
  PRIMARY KEY (project_id, user_id)
);
CREATE INDEX idx_project_execution_team_user ON public.project_execution_team (user_id);

ALTER TABLE public.project_execution_marks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_execution_team ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.project_execution_marks, public.project_execution_team FROM PUBLIC;

COMMIT;
