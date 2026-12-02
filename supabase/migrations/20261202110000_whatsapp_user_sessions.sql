begin;

create table if not exists public.whatsapp_connections (
  user_id bigint primary key references public.user_profiles(id) on delete cascade,
  status text not null default 'disconnected'
    check (status in ('disconnected','connecting','qr_required','connected','auth_failed','error')),
  phone_number text,
  last_connected_at timestamptz,
  last_error text,
  updated_at timestamptz not null default now()
);

alter table public.whatsapp_connections enable row level security;
drop policy if exists whatsapp_connections_no_direct_access on public.whatsapp_connections;
create policy whatsapp_connections_no_direct_access
  on public.whatsapp_connections for all to authenticated
  using (false) with check (false);

insert into storage.buckets (id, name, public, file_size_limit)
values ('whatsapp-sessions', 'whatsapp-sessions', false, 104857600)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

-- Session archives are accessed only by the server-side service-role client.
-- No anon/authenticated policies are created for this private bucket.

commit;
