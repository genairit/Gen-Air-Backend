-- Replace the four engineering project statuses with the five AC-approval statuses.
-- Old definitions are archived with original IDs/names for historical transition labels.
-- Mapping: טרם בעבודה -> טרם פנינו; בעבודה, מחכה לתשובה -> בטיפול; הושלם -> מאושר – סטנדרט.
-- Apply together with the matching backend and frontend: the default stage changes.
BEGIN;
LOCK TABLE public.project_stages, public.projects, public.project_stage_transitions IN SHARE ROW EXCLUSIVE MODE;

CREATE TABLE IF NOT EXISTS public.project_status_five_change_snapshots (
  project_id UUID PRIMARY KEY REFERENCES public.projects(id) ON DELETE CASCADE,
  previous_stage_id UUID NOT NULL REFERENCES public.project_stages(id),
  previous_updated_at TIMESTAMPTZ(3) NOT NULL,
  migrated_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE public.project_status_five_change_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.project_status_five_change_snapshots FROM PUBLIC;
DO $$
DECLARE api_role text;
BEGIN
  FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    EXECUTE format('REVOKE ALL ON TABLE public.project_status_five_change_snapshots FROM %I', api_role);
  END LOOP;
END;
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.project_stages
             WHERE id = '6502a045-2a7d-4bc8-8ba1-36eaedc49a10'::uuid AND deleted_at IS NULL) THEN
    RETURN; -- already applied
  END IF;

  IF (SELECT count(*) FROM public.project_stages WHERE deleted_at IS NULL) <> 4
    OR EXISTS (
      SELECT 1 FROM (VALUES
        ('6502a045-2a7d-4bc8-8ba1-36eaedc49a05'::uuid, 'טרם בעבודה', 0),
        ('6502a045-2a7d-4bc8-8ba1-36eaedc49a02'::uuid, 'בעבודה', 1),
        ('6502a045-2a7d-4bc8-8ba1-36eaedc49a06'::uuid, 'מחכה לתשובה', 2),
        ('6502a045-2a7d-4bc8-8ba1-36eaedc49a07'::uuid, 'הושלם', 3)
      ) AS expected(id, name, position)
      LEFT JOIN public.project_stages s ON s.id = expected.id
      WHERE s.id IS NULL OR s.deleted_at IS NOT NULL OR s.name <> expected.name OR s.position <> expected.position
    ) THEN
    RAISE EXCEPTION 'Unexpected project status catalog; inspect before migrating';
  END IF;

  IF EXISTS (SELECT 1 FROM public.projects WHERE stage_id NOT IN (
      '6502a045-2a7d-4bc8-8ba1-36eaedc49a05'::uuid, '6502a045-2a7d-4bc8-8ba1-36eaedc49a02'::uuid,
      '6502a045-2a7d-4bc8-8ba1-36eaedc49a06'::uuid, '6502a045-2a7d-4bc8-8ba1-36eaedc49a07'::uuid)) THEN
    RAISE EXCEPTION 'Projects reference retired statuses; inspect before migrating';
  END IF;

  INSERT INTO public.project_status_five_change_snapshots (project_id, previous_stage_id, previous_updated_at)
    SELECT id, stage_id, updated_at FROM public.projects;

  DROP TRIGGER project_stages_readonly ON public.project_stages;

  UPDATE public.project_stages SET deleted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
  WHERE id IN ('6502a045-2a7d-4bc8-8ba1-36eaedc49a05'::uuid, '6502a045-2a7d-4bc8-8ba1-36eaedc49a02'::uuid,
               '6502a045-2a7d-4bc8-8ba1-36eaedc49a06'::uuid, '6502a045-2a7d-4bc8-8ba1-36eaedc49a07'::uuid);

  INSERT INTO public.project_stages (id, name, description, tag, color, position) VALUES
    ('6502a045-2a7d-4bc8-8ba1-36eaedc49a10', 'טרם פנינו', NULL, NULL, '#A3A6AD', 0),
    ('6502a045-2a7d-4bc8-8ba1-36eaedc49a11', 'בטיפול', NULL, NULL, '#2F6FDB', 1),
    ('6502a045-2a7d-4bc8-8ba1-36eaedc49a12', 'מאושר – שדרוג', NULL, NULL, '#7A4FD0', 2),
    ('6502a045-2a7d-4bc8-8ba1-36eaedc49a13', 'מאושר – סטנדרט', NULL, NULL, '#237A57', 3),
    ('6502a045-2a7d-4bc8-8ba1-36eaedc49a14', 'לא לוקח מיזוג', NULL, NULL, '#1E2022', 4);

  ALTER TABLE public.projects ALTER COLUMN stage_id SET DEFAULT '6502a045-2a7d-4bc8-8ba1-36eaedc49a10'::uuid;

  UPDATE public.projects SET stage_id = CASE stage_id
    WHEN '6502a045-2a7d-4bc8-8ba1-36eaedc49a05'::uuid THEN '6502a045-2a7d-4bc8-8ba1-36eaedc49a10'::uuid
    WHEN '6502a045-2a7d-4bc8-8ba1-36eaedc49a02'::uuid THEN '6502a045-2a7d-4bc8-8ba1-36eaedc49a11'::uuid
    WHEN '6502a045-2a7d-4bc8-8ba1-36eaedc49a06'::uuid THEN '6502a045-2a7d-4bc8-8ba1-36eaedc49a11'::uuid
    WHEN '6502a045-2a7d-4bc8-8ba1-36eaedc49a07'::uuid THEN '6502a045-2a7d-4bc8-8ba1-36eaedc49a13'::uuid
  END;

  CREATE TRIGGER project_stages_readonly
    BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.project_stages
    FOR EACH STATEMENT EXECUTE FUNCTION public.reject_project_status_definition_change();
END;
$$;
COMMIT;
