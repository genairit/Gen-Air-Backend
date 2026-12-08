-- Unified plan (prototype F1): copy every execution-plan submission into engineering_drawings, so a plan
-- has one lifecycle. After this migration the application no longer writes execution_plan_submissions;
-- the table and its rows stay for rollback and audit. Safe to run twice (a submission whose
-- project + Drive file + version already exists as a drawing is skipped). Apply BEFORE deploying the backend.
-- Prod check 2026-12-12: execution_plan_submissions had 0 rows, so this changes nothing there.
--
-- Status mapping: draft -> planning (not yet handed over), pending -> review, approved -> ready,
-- returned -> returned. Cancelled submissions are not copied (a drawing has no cancelled state).
-- Copied rows carry an empty file body: the submission only ever referenced the Drive file.
-- Version numbers continue after the project's highest drawing version, oldest submission first.

BEGIN;
SET LOCAL lock_timeout = '10s';

INSERT INTO public.engineering_drawings
  (id, project_id, quotation_id, submitter_id, version, status, drive_id, drive_version,
   file_name, content, checklist, events)
SELECT
  gen_random_uuid(),
  s.project_id,
  s.quotation_id,
  s.submitted_by_id,
  COALESCE((SELECT max(d.version) FROM public.engineering_drawings d WHERE d.project_id = s.project_id), 0)
    + row_number() OVER (PARTITION BY s.project_id ORDER BY s.created_at, s.id),
  CASE s.status WHEN 'draft' THEN 'planning' WHEN 'pending' THEN 'review'
                WHEN 'approved' THEN 'ready' ELSE 'returned' END,
  s.drive_file_id,
  s.drive_file_version,
  s.drive_file_name,
  ''::bytea,
  COALESCE((SELECT jsonb_agg(item ->> 'label') FROM jsonb_array_elements(s.checklist) AS item
             WHERE (item ->> 'confirmed')::boolean), '[]'::jsonb),
  COALESCE(
    (SELECT jsonb_agg(e ORDER BY e ->> 'at') FROM (
       SELECT jsonb_build_object('at', to_char(s.submitted_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
                'note', 'הוגשה לבדיקה (הועברה מהגשת תוכנית ביצוע)', 'actorId', s.submitted_by_id,
                'actorName', COALESCE(u.first_name || ' ' || u.last_name, ''), 'checks', '[]'::jsonb,
                'recipient', '', 'status', 'review') AS e
        FROM public.users u WHERE u.id = s.submitted_by_id AND s.submitted_at IS NOT NULL
       UNION ALL
       SELECT jsonb_build_object('at', to_char(s.reviewed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
                'note', COALESCE(s.return_comment, 'אושרה'), 'actorId', s.reviewed_by_id,
                'actorName', COALESCE(r.first_name || ' ' || r.last_name, ''), 'checks', '[]'::jsonb,
                'recipient', '', 'status', CASE s.status WHEN 'approved' THEN 'ready' ELSE 'returned' END)
        FROM public.users r WHERE r.id = s.reviewed_by_id AND s.reviewed_at IS NOT NULL
     ) ev), '[]'::jsonb)
FROM public.execution_plan_submissions s
WHERE s.status <> 'cancelled'
  AND NOT EXISTS (
    SELECT 1 FROM public.engineering_drawings d
     WHERE d.project_id = s.project_id AND d.drive_id = s.drive_file_id AND d.drive_version = s.drive_file_version);

COMMIT;
