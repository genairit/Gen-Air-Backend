BEGIN;

ALTER TABLE public.building_architect_quotations
  ADD COLUMN analysis_state text NOT NULL DEFAULT 'idle'
    CHECK (analysis_state IN ('idle','queued','running','ready','needs_information','failed','edited')),
  ADD COLUMN analysis_actor_id uuid REFERENCES public.users(id),
  ADD COLUMN analysis_generation integer NOT NULL DEFAULT 0,
  ADD COLUMN analysis_attempt integer NOT NULL DEFAULT 0,
  ADD COLUMN analysis_run_at timestamptz,
  ADD COLUMN generated_quote_version integer,
  ADD COLUMN analysis_questions jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN analysis_evidence jsonb NOT NULL DEFAULT '[]'::jsonb;

CREATE INDEX building_architect_pending
  ON public.building_architect_quotations(analysis_run_at)
  WHERE analysis_state IN ('queued','running');

COMMIT;
