-- Reserve the selected room and practitioners on the same transaction as a Frequency booking.
-- NULL keeps the existing service untouched. An empty array pauses physical bookings.
alter table public.space_service_types add column room_pool uuid[]
  check (room_pool is null or cardinality(room_pool)<=32);
alter table public.space_bookings add column assigned_room_id uuid,
  add column assigned_people uuid[],
  add column reserved_span tstzrange,
  add constraint space_booking_room_fkey foreign key(space_id,assigned_room_id)
    references public.space_rental_rooms(space_id,id);
create index bookings_assigned_room_idx on public.space_bookings(space_id,assigned_room_id) where assigned_room_id is not null;
create index bookings_people_idx on public.space_bookings using gin(assigned_people) where assigned_people is not null;
-- Resource reservations are snapshots, independent of subsequent team and service edits.
alter table public.space_bookings add constraint booked_physical_room_exclusive
  exclude using gist (assigned_room_id with =, reserved_span with &&, chain_id with <>)
  where (assigned_room_id is not null and status in ('confirmed','pending'));

create table public.space_practitioner_calendars (
  space_id uuid references public.spaces(id) on delete cascade,
  profile_id uuid references public.profiles(id) on delete cascade,
  hours jsonb check(jsonb_typeof(hours)='array' and jsonb_array_length(hours)=7),
  away tstzrange[] not null default '{}',
  revision int not null default 1,
  primary key(space_id,profile_id)
);
create index space_practitioner_calendars_profile_idx on public.space_practitioner_calendars(profile_id);
alter table public.space_practitioner_calendars enable row level security;
revoke all on public.space_practitioner_calendars from public,anon,authenticated;
grant select,insert,update,delete on public.space_practitioner_calendars to service_role;

create table public.practitioner_calendar_feeds (
  id uuid primary key,
  space_id uuid not null references public.spaces(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  provider text not null check(provider in ('google','outlook','apple')),
  sealed text not null,
  zone text not null,
  checked_at timestamptz not null,
  attempted_at timestamptz not null,
  failed boolean not null default false,
  busy tstzmultirange not null,
  unique(space_id,profile_id,provider)
);
create index practitioner_feeds_profile_idx on public.practitioner_calendar_feeds(profile_id);
create index practitioner_feeds_sync_idx on public.practitioner_calendar_feeds(attempted_at);
alter table public.practitioner_calendar_feeds enable row level security;
revoke all on public.practitioner_calendar_feeds from public,anon,authenticated;
grant select,insert,update,delete on public.practitioner_calendar_feeds to service_role;

-- A person has one diary even if they work at multiple Spaces. Only unavailable intervals
-- are used. Never return another Space's client details or the reason for a block.
create function public.booking_person_free(p_person uuid,p_span tstzrange,p_chain uuid default null)
returns boolean language sql stable security invoker set search_path='' as $$
 select not exists (
   select 1 from public.space_bookings b
   where (b.host_profile_id=p_person or b.assigned_people @> array[p_person])
    and (p_chain is null or b.chain_id<>p_chain)
    and b.status in ('confirmed','pending')
    and not (b.status='pending' and b.guest_confirm_token is not null and b.guest_confirm_expires_at is not null
      and b.guest_confirm_expires_at<=now())
    and coalesce(b.reserved_span,tstzrange(b.starts_at,b.ends_at,'[)')) && p_span
 ) and not exists (
   select 1 from public.space_room_reservations r where r.renter_id=p_person
   and (r.state='confirmed' or (r.state='requested' and r.expires_at>now()))
   and tstzrange(r.occupied_from,r.occupied_to,'[)') && p_span
 ) and not exists (
   select 1 from public.practitioner_calendar_feeds f where f.profile_id=p_person
     and (f.failed or f.checked_at<now()-interval '90 minutes' or f.busy && p_span)
 ) and not exists (
   select 1 from public.space_practitioner_calendars c where c.profile_id=p_person and p_span && any(c.away)
 )
$$;

-- Both the native picker and the insert trigger use this intersection. A start
-- requires the SAME room and the SAME team for the entire buffered interval.
create function public.booking_resource_options(p_space uuid,p_service uuid,p_start timestamptz,
 p_end timestamptz,p_host uuid default null,p_chain uuid default null)
returns table(room uuid, people uuid[], span tstzrange)
language sql stable security invoker set search_path='' as $$
 with settings as (
  select s.time_zone as tz,t.host_mode,t.room_pool,
   coalesce(a.buffer_before_minutes,0) as pre,coalesce(a.buffer_after_minutes,0) as post,
   array(select h.profile_id from public.space_service_type_hosts h where h.space_id=s.id and h.service_type_id=t.id
      order by h.sort_order,h.profile_id) as team
  from public.spaces s join public.space_service_types t on t.space_id=s.id
  left join lateral (select * from public.space_availability_schedules x where x.space_id=s.id and x.active
    order by x.created_at limit 1) a on true
  where s.id=p_space and t.id=p_service and t.active and s.status='active'
   and t.room_pool is not null and p_end=p_start+make_interval(mins=>t.duration_minutes)
 ), groups_ as (
   select s.*,array[h.id] as ids from settings s cross join lateral unnest(s.team) h(id)
      where s.host_mode='turns' and (p_host is null or h.id=p_host)
   union all
   select s.*,s.team from settings s where s.host_mode='together' and cardinality(s.team)>0
     and (p_host is null or p_host=s.team[1])
 ), windows_ as (
   select r.id,r.hours,g.tz,g.ids,array_position(g.room_pool,r.id) as priority,
     p_start-make_interval(mins=>greatest(r.before_min,g.pre)) as a,
     p_end+make_interval(mins=>greatest(r.after_min,g.post)) as b
   from groups_ g join public.space_rental_rooms r on r.space_id=p_space and r.id=any(g.room_pool)
    where r.mode='review' and r.hours is not null
 ), spans as (
   select w.*,tstzrange(a,b,'[)') as occupied,(a at time zone tz)::date as d,
      extract(dow from a at time zone tz)::int as wd from windows_ w
   where a>now() and (b at time zone tz)-(a at time zone tz)=b-a
 )
 select c.id,c.ids,c.occupied from spans c
 where c.a at time zone c.tz>=c.d+make_interval(mins=>(c.hours->c.wd->>0)::int)
   and c.b at time zone c.tz<=c.d+make_interval(mins=>(c.hours->c.wd->>1)::int)
   and not exists (select 1 from unnest(c.ids) u(person) where not exists (
     select 1 from public.space_practitioner_calendars pc
     where pc.space_id=p_space and pc.profile_id=u.person
       and c.a at time zone c.tz>=c.d+make_interval(mins=>(pc.hours->c.wd->>0)::int)
       and c.b at time zone c.tz<=c.d+make_interval(mins=>(pc.hours->c.wd->>1)::int)
       and public.booking_person_free(u.person,c.occupied,p_chain)
   ))
   and not exists(select 1 from public.space_room_reservations r where r.space_id=p_space and r.room_id=c.id
     and (r.state in ('confirmed','blocked') or (r.state='requested' and r.expires_at>now()))
     and tstzrange(r.occupied_from,r.occupied_to,'[)') && c.occupied)
   and not exists(select 1 from public.space_bookings b where b.space_id=p_space and b.assigned_room_id=c.id
     and b.status in ('confirmed','pending') and (p_chain is null or b.chain_id<>p_chain)
     and not (b.status='pending' and b.guest_confirm_token is not null and b.guest_confirm_expires_at is not null
         and b.guest_confirm_expires_at<=now())
     and b.reserved_span && c.occupied)
   and not exists(select 1 from public.space_calendar_entries e where e.space_id=p_space and e.blocks_time
     and e.status<>'cancelled' and e.removed_at is null and e.recurrence_rule is null and e.published_event_id is null
     and (e.hold_expires_at is null or e.hold_expires_at>now())
     and ((e.starts_at at time zone 'UTC') at time zone coalesce(e.time_zone,c.tz))<c.b
     and ((e.ends_at at time zone 'UTC') at time zone coalesce(e.time_zone,c.tz))>c.a)
   and not exists(select 1 from public.events e where (e.space_id=p_space or e.host_space_id=p_space)
     and e.removed_at is null and not coalesce(e.is_cancelled,false) and e.cancelled_at is null
     and e.status='published' and coalesce(e.attendance_mode,'in_person')<>'online'
     and ((e.starts_at at time zone 'UTC') at time zone coalesce(e.time_zone,c.tz))<c.b
     and ((coalesce(e.ends_at,e.starts_at+interval '1 day') at time zone 'UTC') at time zone coalesce(e.time_zone,c.tz))>c.a)
 order by c.priority
$$;


-- Conflict reads and writes take the existing room lock before any person locks.
-- Ordered locks let two Spaces share a practitioner without reversing lock order.
create function public.claim_booking_resources() returns trigger
language plpgsql security invoker set search_path='' as $$
declare
  chosen uuid:=new.assigned_room_id; candidate record; participant uuid; linked boolean; mode_name text;
begin
  if new.status not in ('pending','confirmed') then return new; end if;
  if tg_op='UPDATE' and old.status in ('pending','confirmed')
    and row(old.space_id,old.service_type_id,old.starts_at,old.ends_at,old.host_profile_id)
     is not distinct from row(new.space_id,new.service_type_id,new.starts_at,new.ends_at,new.host_profile_id) then
    if old.status='pending' and new.status='confirmed' and old.assigned_room_id is not null
      and old.guest_confirm_token is not null and old.guest_confirm_expires_at<=now() then
      raise exception 'expired hold' using errcode='23P01';
    end if;
    return new;
  end if;
  if new.service_type_id is not null then
    select t.room_pool is not null,t.host_mode into linked,mode_name from public.space_service_types t
      where t.id=new.service_type_id and t.space_id=new.space_id for share;
  end if;
  new.assigned_room_id:=null; new.assigned_people:=null; new.reserved_span:=null;
  if not coalesce(linked,false) then
    if chosen is not null then raise exception 'unlinked service' using errcode='23P01'; end if;
    -- Preserve unlinked services. An explicitly assigned practitioner still cannot
    -- occupy another Space at the same time as an allocated session or rental.
    if new.host_profile_id is not null then
      perform pg_advisory_xact_lock(hashtextextended('practitioner:'||new.host_profile_id::text,0));
      if exists (select 1 from public.space_bookings b where b.assigned_people @> array[new.host_profile_id]
        and b.status in ('confirmed','pending') and b.chain_id<>new.chain_id
        and not (b.status='pending' and b.guest_confirm_token is not null and b.guest_confirm_expires_at is not null
          and b.guest_confirm_expires_at<=now())
        and b.reserved_span && tstzrange(new.starts_at,new.ends_at,'[)'))
        or exists(select 1 from public.space_room_reservations r where r.renter_id=new.host_profile_id
         and (r.state='confirmed' or (r.state='requested' and r.expires_at>now()))
         and tstzrange(r.occupied_from,r.occupied_to,'[)') && tstzrange(new.starts_at,new.ends_at,'[)')) then
        raise exception 'practitioner busy' using errcode='23P01';
      end if;
    end if;
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('room-rental:'||new.space_id::text,0));
  if mode_name='turns' and new.host_profile_id is null then raise exception 'missing host' using errcode='23P01'; end if;
  for participant in select h.profile_id from public.space_service_type_hosts h
    where h.space_id=new.space_id and h.service_type_id=new.service_type_id order by h.profile_id loop
    perform pg_advisory_xact_lock(hashtextextended('practitioner:'||participant::text,0));
  end loop;
  select * into candidate from public.booking_resource_options(new.space_id,new.service_type_id,
    new.starts_at,new.ends_at,new.host_profile_id,new.chain_id) where room=chosen limit 1;
  if not found then raise exception 'resource busy' using errcode='23P01'; end if;
  new.assigned_room_id:=candidate.room;
  new.assigned_people:=candidate.people;
  new.reserved_span:=candidate.span;
  -- Keep a lead on the existing per-host uniqueness key. All co-hosts are
  -- reserved in the snapshot, even if their service's roster later changes.
  new.host_profile_id:=candidate.people[1];
  return new;
end $$;
create trigger z_claim_booking_resources before insert or update of status,starts_at,ends_at,service_type_id,host_profile_id
 on public.space_bookings for each row execute function public.claim_booking_resources();

create function public.guard_room_against_bookings() returns trigger
language plpgsql security invoker set search_path='' as $$
declare occupied tstzrange:=tstzrange(new.occupied_from,new.occupied_to,'[)');
begin
  if new.state not in ('blocked','requested','confirmed') then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended('room-rental:'||new.space_id::text,0));
  if new.renter_id is not null then
    perform pg_advisory_xact_lock(hashtextextended('practitioner:'||new.renter_id::text,0));
    if not public.booking_person_free(new.renter_id,occupied) then
      raise exception 'practitioner busy' using errcode='23P01';
    end if;
  end if;
  if exists(select 1 from public.space_bookings b where b.space_id=new.space_id and b.assigned_room_id=new.room_id
      and b.status in ('confirmed','pending') and b.reserved_span && occupied
      and not (b.status='pending' and b.guest_confirm_token is not null and b.guest_confirm_expires_at is not null
       and b.guest_confirm_expires_at<=now())) then
    raise exception 'room busy' using errcode='23P01';
  end if;
  return new;
end $$;
create trigger guard_room_against_bookings before insert or update of state,occupied_from,occupied_to
 on public.space_room_reservations for each row execute function public.guard_room_against_bookings();

-- Return eligible rooms by slot. Individual busy times, booking details and host ids
-- stay server-side. The caller supplies the expanded recurring and mirrored busy
-- periods. Check them against the same padded span as the physical room.
create function public.booking_resource_slots(p_space uuid,p_service uuid,p_slots jsonb,p_busy jsonb,
 p_reschedule uuid default null)
returns jsonb language sql stable security invoker set search_path='' as $$
 with candidates as (
  select x.* from jsonb_to_recordset(p_slots) x(idx int,a timestamptz,b timestamptz,host uuid)
 ), ignored as (
   select chain_id from public.space_bookings where id=p_reschedule and space_id=p_space
 ), busy as materialized (
   select * from jsonb_to_recordset(p_busy) x(a timestamptz,b timestamptz,host uuid)
 )
 select coalesce(jsonb_agg(jsonb_build_object('idx',valid.idx,'id',valid.room,'name',valid.name)
   order by valid.idx,valid.name,valid.room),'[]'::jsonb)
 from (
   select distinct v.idx,z.room,r.name from candidates v
   cross join lateral public.booking_resource_options(p_space,p_service,v.a,v.b,v.host,(select chain_id from ignored)) z
   join public.space_rental_rooms r on r.id=z.room and r.space_id=p_space
   where not exists(select 1 from busy h where (h.host is null or h.host=any(z.people))
      and h.a<upper(z.span) and h.b>lower(z.span))
 ) valid
$$;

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
   r.hours -> (extract(dow from p_day)::int) as bounds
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
  and (p_person is null or public.booking_person_free(p_person,tstzrange(c.a,c.b,'[)')))
  and not exists(select 1 from public.space_bookings q
    where q.space_id=p_space and q.assigned_room_id=c.id and q.status in ('confirmed','pending')
     and not (q.status='pending' and q.guest_confirm_token is not null and q.guest_confirm_expires_at is not null
       and q.guest_confirm_expires_at<=now())
     and q.reserved_span && tstzrange(c.a,c.b,'[)'))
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



-- The server verifies Space permissions. Self service is limited to the caller's
-- own hours, time away and confirmed assignments. No credential data is stored.
create function public.booking_calendar_action(p_space uuid,p_actor uuid,p_admin boolean,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 op text:=p_input->>'op'; person uuid:=p_actor; tz text; target uuid; pool uuid[]; hosts uuid[];
 item jsonb; hours_ jsonb; schedule public.space_practitioner_calendars; output jsonb; ids uuid[];
 x timestamptz; y timestamptz; mode_ text; existing uuid[]; room_staff boolean; practitioner boolean;
begin
 select time_zone into tz from public.spaces where id=p_space and status='active';
 if tz is null or p_actor is null then raise exception 'access denied'; end if;
 -- Only the Space's current booking roster and recognized practitioners may be assigned.
 select array_agg(distinct q.id) into ids from (
    select h.profile_id as id from public.space_service_type_hosts h where h.space_id=p_space
    union select m.profile_id from public.space_room_members m where m.space_id=p_space and m.valid_through>=(now() at time zone tz)::date
    union select m.member_profile_id from public.space_memberships m join public.space_membership_tiers t
     on t.space_id=m.space_id and t.id=m.tier_id where m.space_id=p_space and m.status='active'
     and m.payment_status='active' and t.is_active
     and lower(t.name) in ('healing collective','holistic healing collective','practitioner healing collective')
 ) q;
 room_staff:=op='read' and (coalesce(p_admin,false) or coalesce((p_input->>'roomStaff')::boolean,false));
 practitioner:=coalesce(person=any(ids),false) or exists(select 1 from public.space_bookings b where b.space_id=p_space and b.assigned_people @> array[person]
       and b.status in ('pending','confirmed') and b.ends_at>now());
 if not room_staff and not practitioner and not (op='assign' and p_admin is true) then
   if op='read' then return '{}'::jsonb; end if;
   raise exception 'access denied';
 end if;
 if op='read' then
   select * into schedule from public.space_practitioner_calendars c where c.space_id=p_space and c.profile_id=person;
   output:=jsonb_build_object('practitioner',practitioner,'feeds',coalesce((select jsonb_agg(jsonb_build_object('provider',f.provider,
      'checked',f.checked_at,'failed',f.failed or f.checked_at<now()-interval '90 minutes'))
     from public.practitioner_calendar_feeds f where f.space_id=p_space and f.profile_id=person),'[]'::jsonb),
     'revision',coalesce(schedule.revision,0),'hours',schedule.hours,
     'away',coalesce((select jsonb_agg(jsonb_build_object('a',lower(r),'b',upper(r)) order by lower(r))
       from unnest(schedule.away) r where upper(r)>now()),'[]'::jsonb),
     'sessions',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'mine',b.assigned_people @> array[person],'name',s.name,'room',r.name,
        'status',b.status,'a',b.starts_at,'b',b.ends_at,
        'people',(select array_agg(coalesce(p.display_name,p.handle) order by p.handle)
         from public.profiles p where p.id=any(b.assigned_people))) order by b.starts_at)
       from public.space_bookings b join public.space_rental_rooms r on r.space_id=b.space_id and r.id=b.assigned_room_id
       left join public.space_service_types s on s.id=b.service_type_id and s.space_id=b.space_id
       where b.space_id=p_space and (room_staff or b.assigned_people @> array[person]) and b.ends_at>now()
         and b.status in ('pending','confirmed') and not (b.status='pending' and b.guest_confirm_token is not null
           and b.guest_confirm_expires_at is not null and b.guest_confirm_expires_at<=now())),'[]'::jsonb));
   if p_admin then
     output:=output||jsonb_build_object('services',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,
       'name',s.name,'mode',s.host_mode,'rooms',s.room_pool,'people',array(select h.profile_id from
       public.space_service_type_hosts h where h.space_id=p_space and h.service_type_id=s.id order by h.sort_order))
       order by s.name) from public.space_service_types s where s.space_id=p_space and s.active),'[]'::jsonb),
       'practitioners',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',coalesce(p.display_name,p.handle),
         'ready',exists(select 1 from public.space_practitioner_calendars c where c.space_id=p_space and c.profile_id=p.id
           and exists(select 1 from jsonb_array_elements(c.hours) j where j<>'null'::jsonb))) order by p.handle)
         from public.profiles p where p.id=any(ids)),'[]'::jsonb));
   end if;
   return output;
 end if;
 perform pg_advisory_xact_lock(hashtextextended('room-rental:'||p_space::text,0));
 if op='assign' and p_admin then
   target:=(p_input->>'service')::uuid;
   mode_:=p_input->>'mode';
   pool:=array(select value::uuid from jsonb_array_elements_text(p_input->'rooms'));
   hosts:=array(select value::uuid from jsonb_array_elements_text(p_input->'people'));
   select room_pool into existing from public.space_service_types where id=target and space_id=p_space and active for update;
   if not found or mode_ not in ('turns','together') or cardinality(hosts) not between 1 and 20
     or not coalesce(hosts<@ids,false)
     or (select count(distinct v) from unnest(hosts) v)<>cardinality(hosts)
     or (select count(*) from public.space_rental_rooms r where r.space_id=p_space and r.id=any(pool)
         and r.mode='review')<>cardinality(pool)
     then raise exception 'invalid assignment'; end if;
   if exists(select 1 from public.space_bookings b where b.service_type_id=target and b.space_id=p_space
     and b.status in ('pending','confirmed') and b.ends_at>now() and b.assigned_room_id is null) then
     raise exception 'unassigned appointments'; end if;
   update public.space_service_types set host_mode=mode_,room_pool=pool where id=target and space_id=p_space;
   delete from public.space_service_type_hosts where space_id=p_space and service_type_id=target;
   insert into public.space_service_type_hosts(space_id,service_type_id,profile_id,sort_order)
     select p_space,target,v,i-1 from unnest(hosts) with ordinality u(v,i);
   return '{"ok":true}';
 end if;
 if op not in ('hours','away','return') then raise exception 'access denied'; end if;
 perform pg_advisory_xact_lock(hashtextextended('practitioner:'||person::text,0));
 select * into schedule from public.space_practitioner_calendars c where c.space_id=p_space and c.profile_id=person for update;
 if coalesce(schedule.revision,0) is distinct from (p_input->>'revision')::int then raise exception 'changed'; end if;
 if op='hours' then
   hours_:=p_input->'hours';
   for item in select * from jsonb_array_elements(hours_) loop
     if item='null'::jsonb then continue; end if;
     if (item->>0)::int<0 or (item->>1)::int>1440 or (item->>0)::int>=(item->>1)::int then raise exception 'hours invalid'; end if;
   end loop;
   insert into public.space_practitioner_calendars(space_id,profile_id,hours) values(p_space,person,hours_)
      on conflict(space_id,profile_id) do update set hours=excluded.hours,revision=space_practitioner_calendars.revision+1;
 else
   if op='away' then
     x:=((p_input->>'day')::date+make_interval(mins=>(p_input->>'minute')::int)) at time zone tz;
     y:=((p_input->>'day')::date+make_interval(mins=>(p_input->>'end')::int)) at time zone tz;
   else
     x:=(p_input->>'a')::timestamptz; y:=(p_input->>'b')::timestamptz;
   end if;
   if schedule.revision is null or x>=y or y<now() or x is null or y is null then raise exception 'bad date'; end if;
   if op='away' and not public.booking_person_free(person,tstzrange(x,y,'[)')) then raise exception 'changed'; end if;
   update public.space_practitioner_calendars c set revision=c.revision+1,away=
     case when op='away' then array_append(array(select v from unnest(c.away) v where upper(v)>now()),tstzrange(x,y,'[)'))
       else array_remove(c.away,tstzrange(x,y,'[)')) end where c.space_id=p_space and c.profile_id=person;
 end if;
 return '{"ok":true}';
end $$;

revoke all on function public.booking_person_free(uuid,tstzrange,uuid) from public,anon,authenticated;
grant execute on function public.booking_person_free(uuid,tstzrange,uuid) to service_role;
revoke all on function public.booking_resource_options(uuid,uuid,timestamptz,timestamptz,uuid,uuid) from public,anon,authenticated;
grant execute on function public.booking_resource_options(uuid,uuid,timestamptz,timestamptz,uuid,uuid) to service_role;
revoke all on function public.claim_booking_resources() from public,anon,authenticated;
grant execute on function public.claim_booking_resources() to service_role;
revoke all on function public.guard_room_against_bookings() from public,anon,authenticated;
grant execute on function public.guard_room_against_bookings() to service_role;
revoke all on function public.booking_resource_slots(uuid,uuid,jsonb,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.booking_resource_slots(uuid,uuid,jsonb,jsonb,uuid) to service_role;
revoke all on function public.booking_calendar_action(uuid,uuid,boolean,jsonb) from public,anon,authenticated;
grant execute on function public.booking_calendar_action(uuid,uuid,boolean,jsonb) to service_role;
