-- Purpose: let engineers and engineering leads create quotations and tasks from
-- apartment and project pages (the actions were hidden for these roles).
-- Date: 2026-12-06
BEGIN;

INSERT INTO role_permissions (role, permission_key)
SELECT role::user_role, permission_key
FROM (VALUES ('engineer'), ('engineering_lead')) AS roles(role)
CROSS JOIN (VALUES ('quotations.create'), ('tasks.create')) AS keys(permission_key)
ON CONFLICT (role, permission_key) DO NOTHING;

COMMIT;
