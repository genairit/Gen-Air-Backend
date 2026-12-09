-- Unified plan lifecycle (prototype F1): a plan can exist before its file
-- ('planning') and after approval it can be handed to execution ('executing').
BEGIN;

ALTER TABLE public.engineering_drawings
  DROP CONSTRAINT IF EXISTS engineering_drawings_status_check;
ALTER TABLE public.engineering_drawings
  ADD CONSTRAINT engineering_drawings_status_check CHECK (status IN
    ('planning','review','ready','sent','returned','accepted','complete','executing'));

ALTER TABLE public.engineering_drawings
  ALTER COLUMN drive_id DROP NOT NULL,
  ALTER COLUMN drive_version DROP NOT NULL,
  ALTER COLUMN file_name DROP NOT NULL,
  ALTER COLUMN content DROP NOT NULL;

-- Only a plan that is still being designed may lack its file.
ALTER TABLE public.engineering_drawings
  ADD CONSTRAINT engineering_drawings_file_present CHECK (
    status = 'planning' OR
    (drive_id IS NOT NULL AND drive_version IS NOT NULL AND file_name IS NOT NULL AND content IS NOT NULL)
  );

COMMIT;
