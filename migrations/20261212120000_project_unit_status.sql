-- Apartment status (prototype unit statuses): one of the admin's settings list, shown on the apartment.
-- Additive: one nullable column, nothing existing changes. Apply BEFORE deploying the backend.

BEGIN;
SET LOCAL lock_timeout = '10s';

ALTER TABLE public.projects ADD COLUMN unit_status varchar(60);

COMMIT;
