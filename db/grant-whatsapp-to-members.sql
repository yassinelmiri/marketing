-- Native PostgreSQL migration: grant WhatsApp access to every Membre.
-- Safe to run more than once. Does not modify Admin or Manager permissions.
BEGIN;

INSERT INTO permissions (nom, code, description)
VALUES ('Accès WhatsApp', 'whatsapp.access', 'Accès au module Bot WhatsApp')
ON CONFLICT (code) DO NOTHING;

-- Role grant applies to existing and future users assigned to Membre.
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.code = 'whatsapp.access'
WHERE lower(trim(r.nom)) IN ('membre', 'member')
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- Clear any previous per-user denial for current Members.
INSERT INTO user_permissions (user_id, permission_id, granted)
SELECT u.id, p.id, true
FROM user_profiles u
JOIN roles r ON r.id = u.role_id
JOIN permissions p ON p.code = 'whatsapp.access'
WHERE lower(trim(r.nom)) IN ('membre', 'member')
ON CONFLICT (user_id, permission_id)
DO UPDATE SET granted = true, updated_at = now();

COMMIT;
