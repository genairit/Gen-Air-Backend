-- A short title on a quotation (prototype `q.title`): shown in the list and the editor, searched, printed under the PDF heading.
-- Additive: one column with a default, existing quotes get an empty title. Apply BEFORE deploying the backend.

BEGIN;
SET LOCAL lock_timeout = '10s';

ALTER TABLE public.quotations
  ADD COLUMN title varchar(200) NOT NULL DEFAULT '';

COMMIT;
