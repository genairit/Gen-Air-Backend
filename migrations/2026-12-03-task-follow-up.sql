-- Apply before deploying the task follow-up fields. Existing waits retain their original timeline.
BEGIN;
ALTER TABLE tasks
  ADD COLUMN IF NOT EXISTS waiting_for varchar(200),
  ADD COLUMN IF NOT EXISTS follow_up_at timestamptz(3);
UPDATE tasks SET follow_up_at = updated_at + interval '3 days'
WHERE status = 'waiting_for_response' AND follow_up_at IS NULL AND deleted_at IS NULL;
COMMIT;
