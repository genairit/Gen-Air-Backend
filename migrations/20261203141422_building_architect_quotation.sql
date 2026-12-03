BEGIN;

CREATE TABLE IF NOT EXISTS public.building_architect_quotations (
  project_id uuid PRIMARY KEY REFERENCES public.projects(id) ON DELETE CASCADE,
  quotation_id uuid NOT NULL UNIQUE REFERENCES public.quotations(id),
  source_file_ids text[] NOT NULL CHECK (cardinality(source_file_ids) > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.building_architect_quotations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.building_architect_quotations FROM PUBLIC, anon, authenticated;

COMMIT;
