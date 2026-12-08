-- When a collection milestone falls due (prototype MS_TRIG): on signing, plan approval, start of
-- execution, equipment supply, end of execution, or manual. Additive: one new column with a default,
-- so existing rows read as manual. Apply BEFORE deploying the backend.

BEGIN;
SET LOCAL lock_timeout = '10s';

ALTER TABLE public.project_payment_milestones
  ADD COLUMN trigger_event varchar(20) NOT NULL DEFAULT 'manual'
  CONSTRAINT chk_project_payment_milestones_trigger_event
  CHECK (trigger_event IN ('sign', 'plans', 'exec', 'supply', 'end', 'manual'));

COMMIT;
