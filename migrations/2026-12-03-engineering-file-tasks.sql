BEGIN;
-- A dedicated general work area coexists with any number of manual tasks.
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS is_case_general boolean NOT NULL DEFAULT false,
                        ADD COLUMN IF NOT EXISTS case_checklist jsonb NOT NULL DEFAULT '[]'::jsonb;
CREATE UNIQUE INDEX IF NOT EXISTS uq_tasks_project_case_general ON public.tasks(project_id) WHERE is_case_general;
COMMIT;
