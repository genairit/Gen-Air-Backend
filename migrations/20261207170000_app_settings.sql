-- App settings (הגדרות): key/value configuration edited by admins — company details, mail templates,
-- editable lists (cancel reasons, plan checklist, folder standard ...). Adds the settings.manage permission.
-- Additive: one new table, one new permission. Apply BEFORE deploying the backend.

BEGIN;
SET LOCAL lock_timeout = '10s';

CREATE TABLE public.app_settings (
  key varchar(60) PRIMARY KEY,
  value jsonb NOT NULL,
  updated_by uuid REFERENCES public.users(id),
  created_at timestamptz(3) NOT NULL DEFAULT now(),
  updated_at timestamptz(3) NOT NULL DEFAULT now()
);

ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_settings FROM PUBLIC, anon, authenticated;

-- permissions.feature / .action were dropped by 2026-11-08; older databases may still have them.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'permissions' AND column_name = 'feature'
  ) THEN
    INSERT INTO public.permissions (key, feature, action)
    VALUES ('settings.manage', 'settings', 'manage')
    ON CONFLICT (key) DO NOTHING;
  ELSE
    INSERT INTO public.permissions (key)
    VALUES ('settings.manage')
    ON CONFLICT (key) DO NOTHING;
  END IF;
END $$;

INSERT INTO role_permissions (role, permission_key)
VALUES ('system_admin', 'settings.manage')
ON CONFLICT (role, permission_key) DO NOTHING;

COMMIT;
