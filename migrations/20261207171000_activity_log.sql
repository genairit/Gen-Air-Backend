-- Activity log (יומן): who did what on a project, quote, plan, task or client. Shown in each entity's log and
-- merged in the project history tab. Additive: one new table. Apply BEFORE deploying the backend.

BEGIN;
SET LOCAL lock_timeout = '10s';

CREATE TABLE public.activity_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type varchar(40) NOT NULL,
  entity_id uuid NOT NULL,
  project_id uuid REFERENCES public.projects(id),
  text varchar(500) NOT NULL,
  actor_id uuid REFERENCES public.users(id),
  created_at timestamptz(3) NOT NULL DEFAULT now(),
  updated_at timestamptz(3) NOT NULL DEFAULT now()
);
CREATE INDEX idx_activity_logs_entity ON public.activity_logs (entity_type, entity_id, created_at DESC);
CREATE INDEX idx_activity_logs_project ON public.activity_logs (project_id, created_at DESC);

ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.activity_logs FROM PUBLIC, anon, authenticated;

COMMIT;
