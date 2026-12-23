-- Moving a Circle into a Space counts against that Space's Circles, under the same lock as a create.
-- PROPOSAL: tested on a disposable local Postgres only.
--
-- WHAT WAS WRONG. lib/circles/transfer.ts moved a Circle into a Space by setting circles.space_id
-- and asked nothing about the Space's allowance (space_circles). A Space on 5 of 5 could attach a
-- sixth, and a transfer racing a create could both take the last place.
--
-- WHAT THIS DOES. circle_attach_within_cap takes the SAME advisory lock as
-- circle_draft_create_within_cap (20270402040300): 'space_circles:<destination Space>'. Under it,
-- it counts the destination's Circles and moves this one or refuses. So a create and a transfer,
-- or two transfers, for the last place are answered one after the other.
--   . The cap stays app policy: the caller passes the number, or null for no limit.
--   . An archived Circle is not counted by the meter, so moving one is never refused.
--   . _from is the Space the caller read the Circle in. If it has moved since, nothing is written.
--   . A Circle already in the destination is 'replayed': a retry writes nothing and uses no place.
--   . Only space_id is written. A move to a person (root Space, new Host) is not this function.
--
-- Returns jsonb { status, used? }: attached | replayed | over_cap | moved | not_found
--
-- SECURITY INVOKER, service role only. Additive and safe to re-run. The app keeps a count-then-write
-- when this function is not installed.
--
-- ROLLBACK: drop function public.circle_attach_within_cap(uuid, uuid, uuid, integer);

begin;

create or replace function public.circle_attach_within_cap(
  _circle uuid,
  _space  uuid,
  _from   uuid,
  _cap    integer
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_space  uuid;
  v_status text;
  v_used   integer;
begin
  if _circle is null or _space is null then
    raise exception 'a Circle and a destination Space are required' using errcode = '22023';
  end if;

  -- The lock circle_draft_create_within_cap takes for this Space and meter.
  perform pg_advisory_xact_lock(hashtextextended('space_circles:' || _space::text, 0));

  select space_id, status::text into v_space, v_status from public.circles where id = _circle for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_space = _space then
    return jsonb_build_object('status', 'replayed');
  end if;
  if v_space is distinct from _from then
    return jsonb_build_object('status', 'moved');
  end if;

  if _cap is not null and v_status in ('draft', 'forming', 'active') then
    select count(*) into v_used from public.circles
     where space_id = _space and status::text in ('draft', 'forming', 'active');
    if v_used + 1 > _cap then
      return jsonb_build_object('status', 'over_cap', 'used', v_used);
    end if;
  end if;

  update public.circles set space_id = _space where id = _circle;
  return jsonb_build_object('status', 'attached');
end;
$$;

comment on function public.circle_attach_within_cap(uuid, uuid, uuid, integer) is
  'Moves one Circle into a Space under the advisory lock circle_draft_create_within_cap takes for that Space (space_circles). The app passes the cap; null means no limit. Called by lib/circles/capacity.ts through the service-role client only.';

revoke execute on function public.circle_attach_within_cap(uuid, uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.circle_attach_within_cap(uuid, uuid, uuid, integer) to service_role;

commit;
