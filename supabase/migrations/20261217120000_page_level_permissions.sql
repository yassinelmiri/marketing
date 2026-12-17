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
