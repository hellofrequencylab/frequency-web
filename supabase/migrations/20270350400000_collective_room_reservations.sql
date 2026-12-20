-- Room inventory belongs to a Space. A renter is an individual profile.
-- True instants here. Calendar entries and events use local wall time encoded as UTC.
create table public.space_rental_rooms (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 65),
  main boolean not null default false,
  mode text not null default 'review' check (mode in ('review','closed')),
  -- Seven Sunday-first [open,close] pairs in local minutes. null = closed.
  hours jsonb check (jsonb_typeof(hours)='array' and jsonb_array_length(hours)=7),
  before_min integer not null default 0 check (before_min between 0 and 120),
  after_min integer not null default 0 check (after_min between 0 and 120),
  public_cents integer not null check (public_cents between 100 and 1000000),
  member_cents integer not null check (member_cents between 100 and 1000000),
  revision integer not null default 1,
  unique (space_id, id),
  unique (space_id, name)
);
-- Staff can recognize an existing practitioner through the paid-through date,
-- independent of any other business's subscriptions or a person's staff role.
create table public.space_room_members (
  space_id uuid not null references public.spaces(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  valid_through date not null,
  primary key (space_id,profile_id)
);
create table public.space_room_reservations (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null,
  room_id uuid not null,
  renter_id uuid references public.profiles(id) on delete set null,
  state text not null check (state in ('requested','confirmed','blocked','cancelled','expired')),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  occupied_from timestamptz not null,
  occupied_to timestamptz not null,
  expires_at timestamptz,
  price_cents integer check (price_cents >= 0),
  headcount integer check (headcount between 1 and 999),
  setup_note text check (length(setup_note)<=400),
  member_rate boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (space_id,room_id) references public.space_rental_rooms(space_id,id) on delete cascade,
  check (occupied_from <= starts_at and starts_at < ends_at and ends_at <= occupied_to),
  check (state <> 'requested' or expires_at is not null),
  constraint room_time_exclusive exclude using gist
    (room_id with =, tstzrange(occupied_from, occupied_to, '[)') with &&)
    where (state in ('requested','confirmed','blocked')),
  constraint room_renter_exclusive exclude using gist
    (renter_id with =, tstzrange(occupied_from, occupied_to, '[)') with &&)
    where (state in ('requested','confirmed') and renter_id is not null)
);
create index space_room_members_profile_id_idx on public.space_room_members(profile_id);
create index space_room_schedule on public.space_room_reservations(space_id,occupied_to);
create index space_room_renter on public.space_room_reservations(renter_id,starts_at);
alter table public.space_rental_rooms enable row level security;
alter table public.space_room_members enable row level security;
alter table public.space_room_reservations enable row level security;
revoke all on public.space_rental_rooms from public, anon, authenticated;
revoke all on public.space_room_members from public, anon, authenticated;
revoke all on public.space_room_reservations from public, anon, authenticated;
grant select, insert, update, delete on public.space_rental_rooms, public.space_room_members, public.space_room_reservations to service_role;

-- A single server-side inventory calculation for the date picker and the final write.
-- p_busy contains the expanded occurrences of repeating calendar holds, read by the server.
create or replace function public.room_rental_slots(
 p_space uuid, p_person uuid, p_day date, p_duration int, p_busy jsonb
) returns table(room uuid, minute int, slot_start timestamptz, slot_end timestamptz,
                  busy_start timestamptz, busy_end timestamptz, member boolean, amount int)
language sql stable security invoker set search_path = '' as $$
 with settings as (
  select s.time_zone as tz, s.id, exists(
    select 1 from public.space_room_members m where m.space_id=p_space and m.profile_id=p_person and m.valid_through>=p_day
  ) or exists(
    select 1 from public.space_memberships m join public.space_membership_tiers t on m.tier_id=t.id and m.space_id=t.space_id
    where m.space_id=p_space and m.member_profile_id=p_person and m.status='active' and m.payment_status='active'
      and t.is_active and lower(t.name) in ('healing collective','holistic healing collective','practitioner healing collective')
  ) as eligible
  from public.spaces s where s.id=p_space and s.slug='shearkarma' and s.status='active'
 ), inventory as (
  select r.*,s.tz,s.eligible,
   case when r.hours is null and r.mode='review' then '[0,1440]'::jsonb
        else r.hours -> (extract(dow from p_day)::int) end as bounds
  from public.space_rental_rooms r join settings s on s.id=r.space_id
  where r.mode<>'closed' and p_duration between 60 and 480 and p_duration%60=0
    and p_day between (now() at time zone s.tz)::date and (now() at time zone s.tz)::date+90
 ), slots as (
  select r.*, x as mm, (p_day+make_interval(mins=>x)) at time zone r.tz as t
  from inventory r cross join lateral generate_series(0,1410,30) x
  where x-r.before_min >= (r.bounds->>0)::int and x+p_duration+r.after_min <= (r.bounds->>1)::int
 ), candidates as (
  select s.*,t+make_interval(mins=>p_duration) as t2,
    t-make_interval(mins=>s.before_min) as a,t+make_interval(mins=>p_duration+s.after_min) as b
  from slots s
 ), busy as (
  select v.room_id as rid, v.renter_id as who, v.occupied_from as a,v.occupied_to as b
  from public.space_room_reservations v where v.space_id=p_space and v.state in ('confirmed','requested','blocked')
    and (v.state<>'requested' or v.expires_at>now()) and v.occupied_to>now()
 )
 select c.id,c.mm,c.t,c.t2,c.a,c.b,c.eligible,
    (case when c.eligible then coalesce(c.member_cents,c.public_cents) else c.public_cents end)*(p_duration/60)
 from candidates c
 where c.a>now()
  -- Exclude nonexistent wall times and intervals straddling a clock change.
  and c.t at time zone c.tz=p_day+make_interval(mins=>c.mm)
  and c.b at time zone c.tz=p_day+make_interval(mins=>c.mm+p_duration+c.after_min)
  and c.a at time zone c.tz=p_day+make_interval(mins=>c.mm-c.before_min)
  and not exists(select 1 from busy v where (v.rid=c.id or v.who=p_person) and v.a<c.b and v.b>c.a)
  and not exists(select 1 from public.space_calendar_entries e
    where e.space_id=p_space and e.blocks_time and e.removed_at is null and e.status<>'cancelled'
      and e.published_event_id is null and e.recurrence_rule is null
      and (e.hold_expires_at is null or e.hold_expires_at>now())
      and ((e.starts_at at time zone 'UTC') at time zone e.time_zone)<c.b
      and ((e.ends_at at time zone 'UTC') at time zone e.time_zone)>c.a)
  and not exists(select 1 from jsonb_to_recordset(p_busy) as h(a timestamptz,b timestamptz)
    where h.a<c.b and h.b>c.a)
  and not exists(select 1 from public.events e
    where (e.space_id=p_space or e.host_space_id=p_space) and e.removed_at is null and not coalesce(e.is_cancelled,false)
      and e.cancelled_at is null and e.status='published' and coalesce(e.attendance_mode,'in_person')<>'online'
      and ((e.starts_at at time zone 'UTC') at time zone coalesce(e.time_zone,c.tz))<c.b
      and ((coalesce(e.ends_at,e.starts_at+interval '1 day') at time zone 'UTC') at time zone coalesce(e.time_zone,c.tz))>c.a)
$$;
revoke all on function public.room_rental_slots(uuid,uuid,date,int,jsonb) from public, anon, authenticated;
grant execute on function public.room_rental_slots(uuid,uuid,date,int,jsonb) to service_role;

-- One transaction owns availability, price validation, calendar projections and state changes.
-- Invoked only by authenticated server actions, never by a browser Supabase client.
create or replace function public.room_rental_action(
  p_space uuid,p_person uuid,p_manager boolean,p_input jsonb,p_busy jsonb
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  op text := p_input->>'op';
  tz text;
  today date;
  day_key date := (p_input->>'day')::date;
  dur int := coalesce((p_input->>'duration')::int,60);
  mm int := (p_input->>'minute')::int;
  room_key uuid := (p_input->>'room')::uuid;
  target uuid := (p_input->>'id')::uuid;
  unit public.space_rental_rooms;
  item public.space_room_reservations;
  slot record;
  pair jsonb;
  who uuid;
  price int;
  changed boolean := false;
  at_start timestamptz;
  at_end timestamptz;
  mode_name text;
  result jsonb;
begin
  select s.time_zone into tz from public.spaces s
  where s.id=p_space and s.slug='shearkarma' and s.status='active';
  if tz is distinct from 'America/Los_Angeles' then raise exception 'site unavailable'; end if;
  today := (now() at time zone tz)::date;
  if day_key is null then day_key:=today; end if;
  if op='list' then
    if day_key<today or day_key>today+90 or dur not in (60,120,180,240,300,360,420,480) then
      raise exception 'bad date';
    end if;
    with options as materialized (select * from public.room_rental_slots(p_space,p_person,day_key,dur,p_busy))
    select jsonb_build_object('today',today,'day',day_key,'rooms',coalesce(jsonb_agg(
      jsonb_build_object('id',r.id,'name',r.name,'mode',r.mode,'main',r.main,
        'before',r.before_min,'after',r.after_min,'rate',r.public_cents,'memberRate',r.member_cents,
        'hours',r.hours,'revision',r.revision,
        'times',coalesce((select jsonb_agg(o.minute order by o.minute) from options o where o.room=r.id),'[]'::jsonb),
        'member',coalesce((select o.member from options o where o.room=r.id limit 1),false),
        'price',(select o.amount from options o where o.room=r.id limit 1))
       order by r.main desc,r.name),'[]'::jsonb)) into result
    from public.space_rental_rooms r where r.space_id=p_space and (r.mode<>'closed' or (p_manager and p_person is not null));
    return result;
  end if;
  if p_person is null then raise exception 'sign in required'; end if;
  if op='agenda' then
    select jsonb_build_object('manager',p_manager,'items',coalesce(jsonb_agg(jsonb_build_object(
      'id',v.id,'name',r.name,'status',v.state,'starts',v.starts_at,'ends',v.ends_at,'expires',v.expires_at,
      'headcount',v.headcount,'setup',v.setup_note,'member',v.member_rate,'price',v.price_cents,'own',v.renter_id=p_person,
      'guest',case when p_manager and v.state<>'blocked' then concat_ws(' ',p.display_name,'@'||p.handle) end)
      order by v.starts_at),'[]'::jsonb)) into result
    from public.space_room_reservations v join public.space_rental_rooms r on v.room_id=r.id
    left join public.profiles p on p.id=v.renter_id
    where v.space_id=p_space and (v.renter_id=p_person or p_manager) and v.occupied_to>now()
      and v.state in ('requested','confirmed','blocked') and (v.expires_at is null or v.expires_at>now());
    if p_manager then
      result:=result||jsonb_build_object('members',coalesce((select jsonb_agg(jsonb_build_object('handle',p.handle,'until',m.valid_through) order by p.handle)
       from public.space_room_members m join public.profiles p on p.id=m.profile_id where m.space_id=p_space and m.valid_through>=today),'[]'::jsonb));
    end if;
    return result;
  end if;
  if op not in ('book','cancel') and p_manager is not true then raise exception 'manager required'; end if;
  perform pg_advisory_xact_lock(hashtextextended('room-rental:'||p_space::text,0));
  update public.space_room_reservations set state='expired',updated_at=now()
    where space_id=p_space and state='requested' and expires_at<=now();

  if op='rate' then
    select id into who from public.profiles where lower(handle)=lower(trim(p_input->>'handle'));
    if who is null or day_key>today+730 then raise exception 'invalid practitioner'; end if;
    if (p_input->>'remove')::boolean then
      delete from public.space_room_members where space_id=p_space and profile_id=who;
    else
      if day_key<today then raise exception 'invalid membership end'; end if;
      insert into public.space_room_members(space_id,profile_id,valid_through) values(p_space,who,day_key)
        on conflict (space_id,profile_id) do update set valid_through=excluded.valid_through;
    end if;
    return '{"ok":true}';
  end if;
  if op='save' then
    mode_name:=p_input->>'mode';
    if jsonb_typeof(p_input->'hours') not in ('array','null') then raise exception 'missing schedule'; end if;
    for pair in select * from jsonb_array_elements(nullif(p_input->'hours','null'::jsonb)) loop
      if pair='null'::jsonb then continue; end if;
      if jsonb_typeof(pair)<>'array' or jsonb_array_length(pair)<>2 or (pair->>0)::int is null or (pair->>1)::int is null
       or (pair->>0)::int<0 or (pair->>1)::int>1440 or (pair->>1)::int-(pair->>0)::int<60 then raise exception 'hours invalid'; end if;
    end loop;
    if room_key is null then
      insert into public.space_rental_rooms(space_id,name,mode,hours,before_min,after_min,public_cents,member_cents)
       values(p_space,trim(p_input->>'name'),mode_name,nullif(p_input->'hours','null'::jsonb),(p_input->>'before')::int,(p_input->>'after')::int,
         (p_input->>'rate')::int,(p_input->>'memberRate')::int);
    else
      update public.space_rental_rooms set name=trim(p_input->>'name'),mode=mode_name,hours=nullif(p_input->'hours','null'::jsonb),
        before_min=(p_input->>'before')::int,after_min=(p_input->>'after')::int,public_cents=(p_input->>'rate')::int,
        member_cents=(p_input->>'memberRate')::int,revision=revision+1
       where space_id=p_space and id=room_key and revision=(p_input->>'revision')::int;
      if not found then raise exception 'changed'; end if;
    end if;
    return '{"ok":true}';
  end if;
  if op in ('cancel','approve') then
    select * into item from public.space_room_reservations v where v.id=target and v.space_id=p_space
      and (p_manager or v.renter_id=p_person) and v.state in ('requested','confirmed','blocked') for update;
    if not found or (item.starts_at<=now() and not p_manager) then raise exception 'changed'; end if;
    select * into unit from public.space_rental_rooms where id=item.room_id;
    if op='cancel' then
      update public.space_room_reservations set state='cancelled',updated_at=now() where id=target returning * into item;
      update public.space_calendar_entries set removed_at=now(),removed_by=p_person,status='cancelled'
        where space_id=p_space and source_kind='room_rental' and source_id=target;
    else
      if item.state<>'requested' or item.renter_id is null then raise exception 'changed'; end if;
      -- Recheck everything on approval. Failure rolls this temporary removal back.
      update public.space_room_reservations set state='cancelled' where id=target;
      day_key:=(item.starts_at at time zone tz)::date;
      dur:=(extract(epoch from item.ends_at-item.starts_at)/60)::int;
      select * into slot from public.room_rental_slots(p_space,item.renter_id,day_key,dur,p_busy) s
        where s.room=item.room_id and s.slot_start=item.starts_at;
      if not found or slot.amount is distinct from item.price_cents or slot.member is distinct from item.member_rate then raise exception 'changed'; end if;
      update public.space_room_reservations set state='confirmed',expires_at=null,updated_at=now(),
       occupied_from=slot.busy_start,occupied_to=slot.busy_end where id=target returning * into item;
    end if;
  elsif op='book' then
    select * into unit from public.space_rental_rooms where space_id=p_space and id=room_key;
    if not found or unit.revision is distinct from (p_input->>'revision')::int then raise exception 'changed'; end if;
    select * into slot from public.room_rental_slots(p_space,p_person,day_key,dur,p_busy) s
      where s.room=room_key and s.minute=mm;
    if not found or slot.amount is distinct from (p_input->>'price')::int then raise exception 'changed'; end if;
    if (select count(*) from public.space_room_reservations where renter_id=p_person and space_id=p_space and state='requested')>=3
      and unit.mode='review' then raise exception 'request limit'; end if;
    insert into public.space_room_reservations(space_id,room_id,renter_id,state,starts_at,ends_at,occupied_from,occupied_to,
          member_rate,price_cents,expires_at,headcount,setup_note)
      values (p_space,room_key,p_person,'requested',
        slot.slot_start,slot.slot_end,slot.busy_start,slot.busy_end,slot.member,slot.amount,
        least(clock_timestamp()+interval '24 hours',slot.busy_start), (p_input->>'headcount')::int,nullif(trim(p_input->>'setup'),''))
      returning * into item;
  elsif op='block' then
    if day_key<today or day_key>today+730 or mm<0 or mm+dur>1440 or dur<1 then raise exception 'bad closure'; end if;
    at_start:=(day_key+make_interval(mins=>mm)) at time zone tz;
    at_end:=(day_key+make_interval(mins=>mm+dur)) at time zone tz;
    if at_end<=now() then raise exception 'bad closure'; end if;
    for unit in select * from public.space_rental_rooms where space_id=p_space and (room_key is null or id=room_key) loop
      insert into public.space_room_reservations(space_id,room_id,state,starts_at,ends_at,occupied_from,occupied_to)
       values(p_space,unit.id,'blocked',at_start,at_end,at_start,at_end) returning * into item;
      perform public.room_rental_calendar_entry(p_space,item.id,p_person,unit.name||' · Closed',
        at_start at time zone tz, at_end at time zone tz, tz);
      changed:=true;
    end loop;
    if not changed then raise exception 'missing room'; end if;
    return '{"ok":true}';
  else raise exception 'unknown request';
  end if;
  if item.state='confirmed' then
    perform public.room_rental_calendar_entry(p_space,item.id,null,unit.name||' · Reserved',
      item.occupied_from at time zone tz, item.occupied_to at time zone tz, tz);
  end if;
  return jsonb_build_object('ok',true,'status',item.state,'id',item.id,'renter',item.renter_id,'room',unit.name,
      'starts',item.starts_at,'ends',item.ends_at,'price',item.price_cents,'expires',item.expires_at);
end $$;
revoke all on function public.room_rental_action(uuid,uuid,boolean,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.room_rental_action(uuid,uuid,boolean,jsonb,jsonb) to service_role;
