-- Building's TAMA 38 apartment list (prototype "דירות תמ"א 38"): decides the default owner type of new apartments.
-- Additive: one nullable column, nothing existing changes. Apply BEFORE deploying the backend.

BEGIN;
SET LOCAL lock_timeout = '10s';

ALTER TABLE public.projects ADD COLUMN tama_apartments varchar(500);

COMMIT;
