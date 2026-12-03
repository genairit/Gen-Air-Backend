BEGIN;

-- Keep a quotation linked when its last input is removed from Drive.
ALTER TABLE public.building_architect_quotations
  DROP CONSTRAINT building_architect_quotations_source_file_ids_check;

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
