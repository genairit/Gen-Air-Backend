BEGIN;

CREATE TABLE public.commercial_architect_intakes (
  project_id uuid PRIMARY KEY REFERENCES public.projects(id) ON DELETE CASCADE,
  next_scan_at timestamptz NOT NULL DEFAULT now(),
  source_fingerprint text,
  expected_sheets jsonb NOT NULL DEFAULT '[]'::jsonb,
  alternative_quotes jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX commercial_architect_intakes_due
  ON public.commercial_architect_intakes(next_scan_at);

ALTER TABLE public.commercial_architect_intakes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.commercial_architect_intakes FROM PUBLIC, anon, authenticated;

COMMIT;
