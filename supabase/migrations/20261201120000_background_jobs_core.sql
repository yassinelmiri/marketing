-- Durable background jobs core. Applied through Supabase migrations.
create table if not exists public.background_jobs (
  id uuid primary key default gen_random_uuid(),
  module text not null,
  job_type text not null,
  title text not null,
  status text not null default 'queued' check (status in ('queued','processing','completed','failed','cancelled')),
  priority integer not null default 0,
  progress integer not null default 0 check (progress between 0 and 100),
  processed_items bigint not null default 0,
  total_items bigint,
  payload jsonb not null default '{}'::jsonb,
  result jsonb,
  logs jsonb not null default '[]'::jsonb,
  error_message text,
  created_by bigint references public.user_profiles(id) on delete set null,
  attempts integer not null default 0,
  max_attempts integer not null default 3,
  available_at timestamptz not null default now(),
  locked_at timestamptz,
  locked_by text,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists background_jobs_queue_idx on public.background_jobs(status, priority desc, available_at, created_at);
create index if not exists background_jobs_user_idx on public.background_jobs(created_by, created_at desc);
create index if not exists background_jobs_module_idx on public.background_jobs(module, created_at desc);
create unique index if not exists background_jobs_email_tick_active_uq on public.background_jobs(job_type) where job_type='email.campaign.tick' and status in ('queued','processing');
create unique index if not exists background_jobs_whatsapp_campaign_active_uq on public.background_jobs((payload->>'campaign_id')) where job_type='whatsapp.campaign.send' and status in ('queued','processing');
alter table public.background_jobs enable row level security;
drop policy if exists "background_jobs_admin_select" on public.background_jobs;
create policy "background_jobs_admin_select" on public.background_jobs for select to authenticated using (
  exists (select 1 from public.user_profiles p where p.auth_user_id = auth.uid() and p.role_id = 1)
);
drop policy if exists "background_jobs_admin_write" on public.background_jobs;
create policy "background_jobs_admin_write" on public.background_jobs for all to authenticated using (
  exists (select 1 from public.user_profiles p where p.auth_user_id = auth.uid() and p.role_id = 1)
) with check (
  exists (select 1 from public.user_profiles p where p.auth_user_id = auth.uid() and p.role_id = 1)
);
create or replace function public.claim_background_job(p_worker text, p_types text[] default null)
returns setof public.background_jobs
language plpgsql security definer set search_path = public
as $$
begin
  update public.background_jobs
  set status='failed', error_message='Worker lease expired after retry limit', finished_at=now(), locked_at=null, locked_by=null, updated_at=now()
  where status='processing' and locked_at < now() - interval '10 minutes' and attempts >= max_attempts;
  return query
  with candidate as (
    select id from public.background_jobs
    where (status = 'queued' or (status = 'processing' and locked_at < now() - interval '10 minutes' and attempts < max_attempts))
      and available_at <= now()
      and (p_types is null or job_type = any(p_types))
    order by priority desc, created_at asc
    for update skip locked
    limit 1
  )
  update public.background_jobs j
  set status='processing', locked_at=now(), locked_by=p_worker,
      started_at=coalesce(started_at,now()), attempts=attempts+1, updated_at=now()
  from candidate c where j.id=c.id
  returning j.*;
end;
$$;
revoke all on function public.claim_background_job(text,text[]) from public, anon, authenticated;
grant execute on function public.claim_background_job(text,text[]) to service_role;
