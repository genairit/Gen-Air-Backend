-- "Leave as a draft" (prototype remindAt): the owner chose to come back to a draft later, so the stale-draft
-- follow-up waits until this time (3 days after the choice) instead of counting from the last edit.
-- Additive: one nullable column. Apply BEFORE deploying the backend.

BEGIN;
SET LOCAL lock_timeout = '10s';

ALTER TABLE public.quotations ADD COLUMN remind_at timestamptz;

COMMIT;
