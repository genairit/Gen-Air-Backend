-- Separates hand-written notes (editable by their author) from automatic events in the activity log.
BEGIN;
SET LOCAL lock_timeout = '10s';

ALTER TABLE public.activity_logs
  ADD COLUMN kind varchar(10) NOT NULL DEFAULT 'event' CHECK (kind IN ('event', 'note'));

-- Until now the only writer on the project entity was the "add note" action.
UPDATE public.activity_logs SET kind = 'note' WHERE entity_type = 'project';

COMMIT;
