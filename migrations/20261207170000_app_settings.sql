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

INSERT INTO permissions (key, feature, action)
VALUES ('settings.manage', 'settings', 'manage')
ON CONFLICT (key) DO NOTHING;

INSERT INTO role_permissions (role, permission_key)
VALUES ('system_admin', 'settings.manage')
ON CONFLICT (role, permission_key) DO NOTHING;

COMMIT;
