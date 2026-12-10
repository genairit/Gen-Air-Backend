-- Plan drawer (prototype F3): file slots synced from Drive, saved checklist ticks, manager
-- review note, client / execution file snapshots, drift after execution and the send history.
BEGIN;

ALTER TABLE public.engineering_drawings
  ADD COLUMN IF NOT EXISTS files jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS file_history jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS checks jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS review jsonb,
  ADD COLUMN IF NOT EXISTS client_snapshot jsonb,
  ADD COLUMN IF NOT EXISTS exec_snapshot jsonb,
  ADD COLUMN IF NOT EXISTS drive_drift jsonb,
  ADD COLUMN IF NOT EXISTS drift_acks jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS sends jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.engineering_drawings
  ADD CONSTRAINT engineering_drawings_files_object CHECK (jsonb_typeof(files) = 'object'),
  ADD CONSTRAINT engineering_drawings_file_history_array CHECK (jsonb_typeof(file_history) = 'array'),
  ADD CONSTRAINT engineering_drawings_checks_array CHECK (jsonb_typeof(checks) = 'array'),
  ADD CONSTRAINT engineering_drawings_drift_acks_array CHECK (jsonb_typeof(drift_acks) = 'array'),
  ADD CONSTRAINT engineering_drawings_sends_array CHECK (jsonb_typeof(sends) = 'array');

COMMIT;
