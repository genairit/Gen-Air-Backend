# BOQ estimate to quotation link

Adds nullable `project_boq_estimates.quotation_id` (FK to `quotations`, `ON DELETE SET NULL`).
Apply after `20261210110000_boq_estimate`, before deploying the backend. Existing rows stay null.
Rolling back is `ALTER TABLE project_boq_estimates DROP COLUMN quotation_id`.
