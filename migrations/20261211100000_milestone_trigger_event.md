# Milestone trigger event

Apply the adjacent SQL before deploying the backend. It adds one column to `project_payment_milestones`.

- `trigger_event`: when the stage falls due (`sign`, `plans`, `exec`, `supply`, `end`, `manual`). Existing rows become `manual`.

Rollback: `ALTER TABLE public.project_payment_milestones DROP COLUMN trigger_event;`
