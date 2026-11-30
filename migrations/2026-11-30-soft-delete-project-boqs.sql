-- Purpose: let users delete a purchase bill (כתב רכש) without losing its immutable revision
-- history. Deleted bills keep their rows and revisions and are hidden by `deleted_at`.
-- Date: 2026-11-30
BEGIN;

ALTER TABLE project_boqs ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_project_boqs_project_live
  ON project_boqs (project_id)
  WHERE deleted_at IS NULL;

COMMIT;
