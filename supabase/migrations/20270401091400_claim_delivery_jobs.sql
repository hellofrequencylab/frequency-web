-- The marketing console may claim only delivery jobs, even during crash recovery.
-- Financial instructions and new job kinds stay with the scheduled worker.
create or replace function public.claim_delivery_jobs(_limit integer default 25)
returns setof public.notification_queue
language sql security invoker set search_path = ''
as $$
  update public.notification_queue as q
     set status = 'processing', updated_at = now()
   where q.id in (
     select j.id from public.notification_queue j
      where j.kind in ('email','space-campaign-email','push','sms','inapp')
        and j.run_after <= now()
        and (j.status = 'pending' or (j.status = 'processing' and j.updated_at < now() - interval '5 minutes'))
      order by j.run_after, j.id
      for update skip locked
      limit least(greatest(coalesce(_limit, 25), 0), 100)
   )
  returning q.*;
$$;
revoke all on function public.claim_delivery_jobs(integer) from public, anon, authenticated;
grant execute on function public.claim_delivery_jobs(integer) to service_role;
