-- Per-project TAMA 38 switch with its own rules note (prototype C6). Additive: a boolean (default false) and a nullable text.
-- Apply BEFORE deploying the backend.

BEGIN;
SET LOCAL lock_timeout = '10s';

ALTER TABLE public.projects ADD COLUMN is_tama boolean NOT NULL DEFAULT false;
ALTER TABLE public.projects ADD COLUMN tama_notes varchar(2000);

COMMIT;
