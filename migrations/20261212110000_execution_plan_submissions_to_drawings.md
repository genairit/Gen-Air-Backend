# Execution-plan submissions into the unified plan

Copies every non-cancelled row of `execution_plan_submissions` into `engineering_drawings`
(draft → planning, pending → review, approved → ready, returned → returned; confirmed checklist labels
become the drawing checklist; submit and review become events). Idempotent. The old table is kept
untouched for rollback. Prod had 0 rows on 2026-12-12. Apply before deploying the backend that removes the
`/execution-plan` write endpoints. Rolling back: redeploy the old backend; copied drawings can stay.
