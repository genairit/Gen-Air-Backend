-- Purpose: re-enable automatic project tasks: every project gets exactly one quotation and one planning task.
-- Date: 2026-12-06
-- 1) Widen tasks.title so the longer task labels fit with a maximum-length project name.
-- 2) Backfill the missing protected tasks for existing, non-deleted projects.
-- Idempotent: the unique index uq_tasks_project_protected_type (project_id, task_type) already
-- counts soft-deleted rows, so a project that ever had a task of a type is never given a second one.
BEGIN;
ALTER TABLE public.tasks ALTER COLUMN title TYPE VARCHAR(218);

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
INSERT INTO public.task_status_transitions (task_id, from_status, to_status, changed_by_id, changed_by_role)
SELECT i.id, NULL, i.status, i.created_by_id, (SELECT role FROM creator)
FROM inserted i;
COMMIT;
