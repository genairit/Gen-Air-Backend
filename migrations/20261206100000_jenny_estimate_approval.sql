BEGIN;
SET LOCAL lock_timeout = '10s';

-- Existing quotations, approvals, evidence and job history stay intact.
ALTER TABLE public.building_architect_quotations
  ALTER COLUMN quotation_id DROP NOT NULL,
  ADD COLUMN estimate_id uuid,
  ADD COLUMN option_estimate_ids jsonb NOT NULL DEFAULT '{}'::jsonb,
  DROP CONSTRAINT building_architect_quotations_analysis_state_check,
  ADD CONSTRAINT building_architect_quotations_analysis_state_check
    CHECK (analysis_state IN ('idle','queued','running','estimate_queued','estimate_running','ready','needs_information','failed','edited'));
CREATE INDEX building_architect_estimates_pending
  ON public.building_architect_quotations(analysis_run_at)
  WHERE analysis_state IN ('estimate_queued','estimate_running');
ALTER TABLE public.engineering_estimate_revisions ALTER COLUMN sketch_pdf DROP NOT NULL,
  ADD CONSTRAINT engineering_estimate_revision_sketch_or_approved_quote
    CHECK (sketch_pdf IS NOT NULL OR (approved_at IS NOT NULL AND quotation_id IS NOT NULL));

COMMIT;
