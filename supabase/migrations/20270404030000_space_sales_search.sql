-- SEARCH A SPACE'S WHOLE SALES ARCHIVE (Marketplace, "finish indexed archive search").
--
-- WHY. The archive search read 150 records per source at a time and matched words in the app, so an older
-- sale could only be found by pressing Next page until its window came up. This finds matches across the
-- whole archive in one read, newest first, a page at a time.
--
-- WHAT IT RETURNS. Only the kind, id and time of each match. The app then reads those rows through the same
-- per-Space readers it browses with (lib/commerce/orders.ts, lib/commerce/space-sales.ts), so amounts,
-- shares and refunds have one source and this function can widen nobody's access to them.
--
-- WHICH SALES. The archive's own four sources and rules: orders this Space owns; split orders that pay this
-- Space, matched on THIS Space's lines only, so another seller's item is never confirmed by a search;
-- settled tickets to events it hosts (or owns, with no other host) that are not comps; settled donations.
--
-- HOW WORDS MATCH. Every word must appear in the item, the buyer or the reference, without case, accents or
-- apostrophe style: the same rule as applyOrdersQuery in lib/commerce/orders-view.ts. strpos, not LIKE, so
-- a typed % or _ is only a character.
--
-- INDEXES. Every source starts from the Space's own index (commerce_orders_space_idx,
-- commerce_order_transfers_owner_space_idx, space_donations_space_status_created_idx, the events indexes,
-- event_tickets_event_id_idx), so the cost follows one Space's sales and never the whole table. Item, buyer
-- and reference live in different tables and may each hold a different word, so no single text index could
-- answer the question, and one per table would tax every sale written. test/local-db/space_sales_search.py
-- holds the plan and the time on a large archive.
--
-- SERVICE ROLE ONLY. Additive and idempotent. Until it is applied the app keeps the windowed search.
-- ROLLBACK: drop function if exists public.search_space_sales(uuid, text[], text, integer, integer);

begin;

create or replace function public.search_space_sales(
  _space_id uuid,
  _words text[],
  _source text default null,
  _limit integer default 51,
  _offset integer default 0
)
returns table (kind text, id uuid, at timestamptz)
language sql
stable
set search_path = ''
as $$
  with sales as (
    select 'order' as kind, o.id, coalesce(o.paid_at, o.created_at) as at,
           coalesce(p.display_name, o.guest_email, 'Guest') as buyer,
           (select string_agg(i.title, ' ') from public.commerce_order_items i where i.order_id = o.id) as title
      from public.commerce_orders o
      left join public.profiles p on p.id = o.buyer_profile_id
     where (_source is null or _source = 'orders')
       and o.owner_space_id = _space_id
       and o.status in ('paid', 'fulfilled', 'refunded')
    union all
    select 'order', o.id, coalesce(o.paid_at, o.created_at),
           coalesce(p.display_name, o.guest_email, 'Guest'),
           (select string_agg(i.title, ' ')
              from public.commerce_order_items i
              join public.commerce_products c on c.id = i.product_id
             where i.order_id = o.id and c.owner_kind = 'space' and c.owner_space_id = _space_id)
      from public.commerce_order_transfers t
      join public.commerce_orders o on o.id = t.order_id and o.funds_flow = 'separate'
      left join public.profiles p on p.id = o.buyer_profile_id
     where (_source is null or _source = 'orders')
       and t.owner_kind = 'space' and t.owner_space_id = _space_id
       and o.status in ('paid', 'fulfilled', 'refunded')
    union all
    select 'ticket', k.id, k.succeeded_at, coalesce(p.display_name, k.guest_email, 'Guest'), coalesce(e.title, 'Event')
      from public.events e
      join public.event_tickets k on k.event_id = e.id
      left join public.profiles p on p.id = k.buyer_profile_id
     where (_source is null or _source = 'tickets')
       and (e.host_space_id = _space_id or (e.space_id = _space_id and e.host_space_id is null))
       and k.succeeded_at is not null and k.comped_at is null
       and (k.status in ('succeeded', 'refunded') or k.refunded_at is not null)
    union all
    select 'donation', d.id, d.succeeded_at, coalesce(p.display_name, 'Guest'), 'Donation'
      from public.space_donations d
      left join public.profiles p on p.id = d.donor_profile_id
     where (_source is null or _source = 'donations')
       and d.space_id = _space_id
       and d.succeeded_at is not null
       and (d.status in ('succeeded', 'refunded') or d.refunded_at is not null)
  ), lowered as (
    select s.kind, s.id, s.at, lower(concat_ws(' ', s.title, s.buyer, '#' || s.id::text)) as hay from sales s
  ), searchable as (
    -- Plain ASCII has no accent to take off, and is nearly every row, so only the rest pays for it.
    select l.kind, l.id, l.at,
           case when octet_length(l.hay) = char_length(l.hay) then l.hay
                else translate(regexp_replace(normalize(l.hay, nfd), E'[\u0300-\u036f]', '', 'g'), E'\u2018\u2019', '''''')
           end as hay
      from lowered l
  )
  select s.kind, s.id, s.at
    from searchable s
   where coalesce(cardinality(_words), 0) > 0
     and not exists (select 1 from unnest(_words) w where strpos(s.hay, w) = 0)
   order by s.at desc, s.kind, s.id desc
   limit least(greatest(_limit, 1), 201)
  offset greatest(_offset, 0)
$$;

revoke all on function public.search_space_sales(uuid, text[], text, integer, integer) from public, anon, authenticated;
grant execute on function public.search_space_sales(uuid, text[], text, integer, integer) to service_role;

commit;
