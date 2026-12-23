-- Persist a single notification instruction with the full-refund status.
-- Historical refunds and dispute losses do not opt in. The retry never moves money.
alter table public.commerce_orders add column if not exists refund_notice_due boolean not null default false;

create or replace function public.queue_order_refund_notice()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if old.status in ('paid','fulfilled') and new.status = 'refunded' and new.refund_notice_due then
    insert into public.notification_queue(kind,dedupe_key,max_attempts,run_after,payload)
    values ('order_refund_notice','order-refund-notice:' || new.id,9,now()+interval '2 minutes',
      jsonb_build_object('orderId',new.id));
  end if;
  return new;
end;
$$;
revoke all on function public.queue_order_refund_notice() from public, anon, authenticated;
drop trigger if exists queue_order_refund_notice on public.commerce_orders;
create trigger queue_order_refund_notice after update of status on public.commerce_orders
  for each row execute function public.queue_order_refund_notice();
