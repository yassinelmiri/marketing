-- Give every Member access to the WhatsApp module.
-- Role-level grant covers existing and future users assigned to the Member role.
-- Explicit per-user overrides are enabled for current Members so an old denial
-- does not prevent access after this migration.

insert into public.permissions (nom, code, description)
select 'Bot WhatsApp', 'whatsapp.access', 'Accès au module Bot WhatsApp'
where not exists (
  select 1 from public.permissions where code = 'whatsapp.access'
);

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
cross join public.permissions p
where lower(trim(r.nom)) in ('member', 'membre')
  and p.code = 'whatsapp.access'
  and not exists (
    select 1
    from public.role_permissions rp
    where rp.role_id = r.id
      and rp.permission_id = p.id
  );

insert into public.user_permissions (user_id, permission_id, granted)
select u.id, p.id, true
from public.user_profiles u
join public.roles r on r.id = u.role_id
cross join public.permissions p
where lower(trim(r.nom)) in ('member', 'membre')
  and p.code = 'whatsapp.access'
on conflict (user_id, permission_id)
do update set granted = true, updated_at = now();
