-- Task statuses adopt the engineering prototype's vocabulary. Pure enum-value renames, so every task and every
-- history row keeps its meaning and nothing is rewritten:
--   not_started   -> to_do               (לביצוע)
--   in_review     -> sent_for_approval   (נשלחה לאישור)
--   proposal_sent -> completed           (הושלם)
-- in_progress (בעבודה) and waiting_for_response (מחכה לתשובה) are unchanged.
-- Apply this migration together with the backend deploy that reads the new values.

BEGIN;
SET LOCAL lock_timeout = '10s';

ALTER TYPE public.task_status RENAME VALUE 'not_started' TO 'to_do';
ALTER TYPE public.task_status RENAME VALUE 'in_review' TO 'sent_for_approval';
ALTER TYPE public.task_status RENAME VALUE 'proposal_sent' TO 'completed';

COMMIT;
