-- Prototype project kinds and phase.
-- 1) Project kinds are DATA in project_types (no code depends on a type's name), so the eight prototype kinds are
--    produced by renaming the existing rows in place (ids kept, so every project keeps its type) and inserting the
--    missing ones. Idempotent: renames are guarded by the old name, inserts by NOT EXISTS.
--      לקוחות פרטיים -> דירה פרטית        דירות יוקרה -> דירת יוקרה
--      מסחרי (VRF / צ׳ילרים) -> מבנה ציבורי / מסחרי        אחר -> פרויקט
--    New: דירה בבנייה רוויה, תכנון, מכרז (מכרז may hold apartments). בנייה רוויה and any other existing type
--    (for example מוסד) are kept as they are.
-- 2) projects.phase: the manual project phase (טרם התחיל / בתכנון / בביצוע / בוצע). It is a separate concept from
--    project_stages, which now carry the apartment approval statuses. NULL means "not set by hand".
-- Additive for projects (one nullable column); types are renamed/added. Apply BEFORE deploying the backend.

BEGIN;
SET LOCAL lock_timeout = '10s';

UPDATE public.project_types SET name = 'דירה פרטית', updated_at = now()
  WHERE name = 'לקוחות פרטיים' AND NOT EXISTS (SELECT 1 FROM public.project_types WHERE name = 'דירה פרטית');
UPDATE public.project_types SET name = 'דירת יוקרה', updated_at = now()
  WHERE name = 'דירות יוקרה' AND NOT EXISTS (SELECT 1 FROM public.project_types WHERE name = 'דירת יוקרה');
UPDATE public.project_types SET name = 'מבנה ציבורי / מסחרי', updated_at = now()
  WHERE name = 'מסחרי (VRF / צ׳ילרים)' AND NOT EXISTS (SELECT 1 FROM public.project_types WHERE name = 'מבנה ציבורי / מסחרי');
UPDATE public.project_types SET name = 'פרויקט', updated_at = now()
  WHERE name = 'אחר' AND NOT EXISTS (SELECT 1 FROM public.project_types WHERE name = 'פרויקט');

INSERT INTO public.project_types (name, subtitle, description, tag, icon, position, detail_field_set, can_have_apartments)
SELECT v.name, v.subtitle, v.description, v.tag, v.icon, v.position, v.detail_field_set::project_detail_field_set, v.can_have_apartments
FROM (VALUES
  ('דירה בבנייה רוויה', 'דירה אחת בבניין', 'דירה אחת שתלויה בפרויקט בנייה רוויה קיים.', 'דירה בבניין', 'building', 3, 'private_client', false),
  ('תכנון', 'תכנון בלבד', 'פרויקט תכנון בלבד, בלי ביצוע ובלי דירות.', 'תכנון', 'hvac', 7, 'company', false),
  ('מכרז', 'מכרז', 'מכרז עם בניינים ודירות.', 'מכרז', 'building', 8, 'company', true)
) AS v(name, subtitle, description, tag, icon, position, detail_field_set, can_have_apartments)
WHERE NOT EXISTS (SELECT 1 FROM public.project_types t WHERE t.name = v.name);

-- Prototype display order for the eight kinds; any other existing type goes after them.
UPDATE public.project_types t SET position = o.position
FROM (VALUES
  ('דירה פרטית', 1), ('דירת יוקרה', 2), ('דירה בבנייה רוויה', 3), ('בנייה רוויה', 4),
  ('מבנה ציבורי / מסחרי', 5), ('פרויקט', 6), ('תכנון', 7), ('מכרז', 8)
) AS o(name, position)
WHERE t.name = o.name AND t.position IS DISTINCT FROM o.position;

ALTER TABLE public.projects ADD COLUMN phase varchar(20);
ALTER TABLE public.projects
  ADD CONSTRAINT chk_projects_phase
  CHECK (phase IS NULL OR phase IN ('not_started', 'planning', 'execution', 'done'));

COMMIT;
