-- "Continue later" on a plan (prototype plan.remindAt): the plan owner chose to come back to an unsent plan later,
-- so its follow-up notice waits until this time (3 days after the choice) instead of counting from the last event.
-- Additive: one nullable column. Apply BEFORE deploying the backend.

BEGIN;
SET LOCAL lock_timeout = '10s';

ALTER TABLE public.engineering_drawings ADD COLUMN remind_at timestamptz;

COMMIT;
