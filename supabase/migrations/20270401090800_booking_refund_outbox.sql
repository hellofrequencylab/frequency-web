-- Only a deliberate, authorized cancellation requests money back. Moving an
-- appointment, releasing an expired hold and receiving a refund do not. No
-- historical booking is enrolled. Writes to bookings are service role only.
alter table public.space_bookings add column if not exists refund_by_space boolean;

create or replace function public.queue_cancelled_booking_refund()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  policy jsonb;
  sale record;
begin
  if old.status <> 'confirmed' or new.status <> 'cancelled'
     or new.refund_by_space is null or new.order_id is null then return new; end if;

  if old.order_id is distinct from new.order_id or new.cancelled_at is null then
    raise exception 'Cancellation payment link changed';
  end if;
  select amount_cents, stripe_payment_intent_id, metadata->'refund'->'refunded_cents' as prior
    into strict sale from public.commerce_orders where id = new.order_id;
  if not new.refund_by_space and new.product_id is not null then
    select metadata->'service' into policy from public.commerce_products
      where id = new.product_id and product_kind in ('service','booking');
  end if;
  -- The queue and the cancellation commit together. Leave time for the
  -- interactive attempt. Its receipt and any retry share one provider key.
  insert into public.notification_queue(kind, dedupe_key, max_attempts, run_after, payload)
    values ('booking_refund', 'booking_refund:' || new.id, 9, now() + interval '2 minutes',
      jsonb_build_object('bookingId', new.id, 'orderId', new.order_id,
        'bySpace', new.refund_by_space, 'start', new.starts_at, 'cancelled', new.cancelled_at,
        'paid', sale.amount_cents, 'intent', sale.stripe_payment_intent_id,
        'prior', coalesce(sale.prior, '0'::jsonb),
        'window', policy->'cancellationWindowHours', 'fee', policy->'noShowFeePct'));
  return new;
end;
$$;
revoke all on function public.queue_cancelled_booking_refund() from public, anon, authenticated;
drop trigger if exists queue_cancelled_booking_refund on public.space_bookings;
create trigger queue_cancelled_booking_refund after update of status on public.space_bookings
  for each row execute function public.queue_cancelled_booking_refund();
