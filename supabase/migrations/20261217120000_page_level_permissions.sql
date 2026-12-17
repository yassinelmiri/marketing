-- Add explicit page-level permissions for Prospection and Tasks.
-- Existing users keep their current role/user grants; no access is silently expanded.

insert into public.permissions (nom, code, description)
select seed.nom, seed.code, seed.description
from (values
  ('Accès à la Prospection', 'prospection.access', 'Accès à la page Prospection et à ses opérations de recherche et sauvegarde.'),
  ('Accès à la gestion des tâches', 'tasks.access', 'Accès à la page Gestion des tâches et aux tâches assignées.')
) as seed(nom, code, description)
where not exists (
  select 1 from public.permissions existing where existing.code = seed.code
);

-- Preserve the pages that were previously visible to all non-admin workspace roles.
-- Administrators can still revoke either page for an individual through user_permissions.
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
cross join public.permissions p
where p.code in ('prospection.access', 'tasks.access')
  and lower(trim(r.nom)) not in ('admin', 'administrateur', 'manager', 'gestionnaire')
on conflict do nothing;
