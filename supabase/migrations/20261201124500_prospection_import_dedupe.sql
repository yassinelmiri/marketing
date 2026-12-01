-- Prevent concurrent duplicate Prospection import jobs for identical submissions.
create unique index if not exists background_jobs_prospection_dedupe_active_uq
  on public.background_jobs ((payload->>'dedupe_token'))
  where job_type = 'prospection.list.save'
    and status in ('queued','processing')
    and payload ? 'dedupe_token';
