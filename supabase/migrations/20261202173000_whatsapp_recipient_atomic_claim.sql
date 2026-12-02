-- Atomically lease one WhatsApp recipient so concurrent workers cannot send
-- the same pending recipient at the same time.
begin;

alter table public.whatsapp_campaign_recipients
  drop constraint if exists whatsapp_campaign_recipients_status_check;

alter table public.whatsapp_campaign_recipients
  add constraint whatsapp_campaign_recipients_status_check
  check (status in ('pending','processing','opened','sent','failed','skipped'));

create index if not exists whatsapp_recipients_claim_idx
  on public.whatsapp_campaign_recipients(campaign_id, status, id);

create or replace function public.claim_whatsapp_campaign_recipient(p_campaign_id bigint)
returns setof public.whatsapp_campaign_recipients
language sql
security definer
set search_path = public
as $function$
  with candidate as (
    select r.id
    from public.whatsapp_campaign_recipients r
    join public.whatsapp_campaigns c on c.id = r.campaign_id
    where r.campaign_id = p_campaign_id
      and c.status = 'in_progress'
      and (
        r.status = 'pending'
        or (r.status = 'processing' and r.updated_at < now() - interval '5 minutes')
      )
    order by r.id
    for update of r skip locked
    limit 1
  )
  update public.whatsapp_campaign_recipients r
  set status = 'processing', updated_at = now()
  from candidate
  where r.id = candidate.id
  returning r.*;
$function$;

revoke all on function public.claim_whatsapp_campaign_recipient(bigint) from public, anon, authenticated;
grant execute on function public.claim_whatsapp_campaign_recipient(bigint) to service_role;

commit;

notify pgrst, 'reload schema';
