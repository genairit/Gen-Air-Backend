-- Purpose: re-enable automatic project tasks: every project gets exactly one quotation and one planning task.
-- Date: 2026-12-06
-- 1) Widen tasks.title so the longer task labels fit with a maximum-length project name.
-- 2) Backfill the missing protected tasks for existing, non-deleted projects.
-- The transition rows are written with changed_by_role only when that column exists: it is added by the
-- staged sprint-almon/before_deploy.sql, which runs after the plain migrations on a fresh database. Rows written
-- without it are the legacy rows (NULL snapshot) that sprint-almon/after_deploy.sql backfills.
-- Idempotent: the unique index uq_tasks_project_protected_type (project_id, task_type) already
-- counts soft-deleted rows, so a project that ever had a task of a type is never given a second one.
BEGIN;
ALTER TABLE public.tasks ALTER COLUMN title TYPE VARCHAR(218);

CREATE TEMP TABLE auto_project_task_rows (task_id UUID, status public.task_status, created_by_id UUID, creator_role public.user_role) ON COMMIT DROP;

WITH creator AS (
  SELECT u.id, u.role FROM public.users u WHERE u.deleted_at IS NULL ORDER BY u.created_at ASC LIMIT 1
), wanted(task_type, label, prefix, suffix) AS (
  VALUES
    ('quotation'::public.enum_tasks_task_type, 'הצעת מחיר הזמנה',
     'הכנת הצעת מחיר עבור הפרויקט ',
     ': ריכוז דרישות הלקוח והפריטים הנדרשים, קביעת כמויות ומחירים ובדיקת תנאי התשלום, לצורך הכנת הצעה מסודרת ללקוח.'),
    ('planning'::public.enum_tasks_task_type, 'תכנית',
     'הכנת תכנון עבור הפרויקט ',
     ': בחינת דרישות הפרויקט והתוכניות הזמינות, גיבוש פתרון המיזוג ותיאום הפרטים הנדרשים להכנת תוכנית לביצוע.')
), inserted AS (
  INSERT INTO public.tasks (id, title, description, task_type, project_id, created_by_id)
  SELECT gen_random_uuid(), w.label || ' — ' || p.name, w.prefix || p.name || w.suffix,
         w.task_type, p.id, (SELECT id FROM creator)
  FROM public.projects p CROSS JOIN wanted w
  WHERE p.deleted_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM public.tasks t WHERE t.project_id = p.id AND t.task_type = w.task_type)
  ON CONFLICT DO NOTHING
  RETURNING id, status, created_by_id
)
INSERT INTO auto_project_task_rows (task_id, status, created_by_id, creator_role)
SELECT i.id, i.status, i.created_by_id, (SELECT role FROM creator)
FROM inserted i;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'task_status_transitions' AND column_name = 'changed_by_role'
  ) THEN
    INSERT INTO public.task_status_transitions (task_id, from_status, to_status, changed_by_id, changed_by_role)
    SELECT task_id, NULL, status, created_by_id, creator_role FROM auto_project_task_rows;
  ELSE
    INSERT INTO public.task_status_transitions (task_id, from_status, to_status, changed_by_id)
    SELECT task_id, NULL, status, created_by_id FROM auto_project_task_rows;
  END IF;
END $$;
COMMIT;
