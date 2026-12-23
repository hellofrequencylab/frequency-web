-- Housing: birth chart matching a member can see, matching on the area they searched, and who fits a room.
--
-- ORDER: apply BEFORE the code that ships with it. The code reads the new column, table and function.
--
-- 1. member_match_prefs.housing_chart_opt_in  The member's own switch for roommate matching. Off by default,
--    separate from every other chart switch. A chart counts only when BOTH people turned it on, both want a
--    shared home, and the room is not an entire place. It changes the order of matches and never hides anyone.
-- 2. The blend  Without charts: resonance 35, budget 20, area 15, timing 10, lifestyle 15, out of 95, so nobody
--    loses points for leaving charts off. With charts: 85 percent of that plus 15 percent charts. Replaces the
--    5 percent nobody could see, which counted under the general astrology switch.
-- 3. Area  Uses the place and distance the member searched. It used their home area and ignored the distance.
-- 4. housing_room_seekers  The room's lister sees who fits it. Same consent on both sides.
-- 5. housing_match_alerts takes kind 'room': a seeker hears about a new room once per lister.
-- 6. market_listing_saves  Saved Classifieds, private to the member, like listing_saves for homes.
--
-- What leaves the database about another member: a coarse city, a score rounded down to 5 points, and a
-- three-step lifestyle and chart band. Never a birth detail, a chart, a budget, a date or a coordinate.
-- A listing set to "city only" is measured from a point rounded to about ten kilometres, like its map.
-- Additive and safe to run twice.

begin;

alter table public.member_match_prefs add column if not exists housing_chart_opt_in boolean not null default false;
comment on column public.member_match_prefs.housing_chart_opt_in is
  'The member lets their birth chart count in Housing roommate matches (both sides must opt in). Off by default. Birth details are never shown.';

-- ── Helpers, called only inside the match functions ──────────────────────────

create or replace function public.housing_distance_m(lat_a double precision, lng_a double precision, lat_b double precision, lng_b double precision)
returns double precision language sql immutable strict set search_path = '' as $$
  select 2 * 6371000 * asin(least(1, sqrt(
    power(sin(radians(lat_b - lat_a) / 2), 2)
    + cos(radians(lat_a)) * cos(radians(lat_b)) * power(sin(radians(lng_b - lng_a) / 2), 2))))
$$;

create or replace function public.housing_area_fit(distance_m double precision, radius_m double precision)
returns double precision language sql immutable set search_path = '' as $$
  select case
    when distance_m is null then 0.3
    when distance_m <= greatest(coalesce(radius_m, 25000), 1609) then 1.0
    when distance_m <= 2 * greatest(coalesce(radius_m, 25000), 1609) then 0.6
    else 0.1 end::double precision
$$;

-- 0..1 over the range two real charts fall in (most pairs score 0.49 to 0.63), or the Sun signs when a chart is
-- missing. Null when either birth date is missing.
create or replace function public.housing_chart_term(chart_a jsonb, chart_b jsonb, birth_a date, birth_b date)
returns double precision language sql immutable set search_path = '' as $$
  select greatest(0, least(1, coalesce(
    (public.housing_natal_compat(chart_a, chart_b) - 0.49) / 0.14,
    (public.housing_astro_compat(birth_a, birth_b) - 0.55) / 0.45)))::double precision
  where birth_a is not null and birth_b is not null
$$;

-- 1 = the charts click, 0.5 = they balance, null = nothing to say. A weak pair is never labelled.
create or replace function public.housing_chart_band(term double precision)
returns double precision language sql immutable set search_path = '' as $$
  select case when term >= 0.55 then 1.0 when term >= 0.3 then 0.5 end::double precision
$$;

create or replace function public.housing_match_score(resonance double precision, budget double precision, area double precision,
  timing double precision, lifestyle double precision, chart double precision)
returns double precision language sql immutable set search_path = '' as $$
  select floor(greatest(0, least(1, case when chart is null then b else 0.85 * b + 0.15 * chart end)) * 20 + 1e-6) / 20
  from (select (0.35 * resonance + 0.20 * budget + 0.15 * area + 0.10 * timing + 0.15 * lifestyle) / 0.95 as b) x
$$;

revoke execute on function public.housing_distance_m(double precision, double precision, double precision, double precision) from public, anon, authenticated;
revoke execute on function public.housing_area_fit(double precision, double precision) from public, anon, authenticated;
revoke execute on function public.housing_chart_term(jsonb, jsonb, date, date) from public, anon, authenticated;
revoke execute on function public.housing_chart_band(double precision) from public, anon, authenticated;
revoke execute on function public.housing_match_score(double precision, double precision, double precision, double precision, double precision, double precision) from public, anon, authenticated;

-- ── Rooms ranked for the caller ──────────────────────────────────────────────

drop function if exists public.housing_match_candidates(int);
create function public.housing_match_candidates(_limit int default 20)
returns table (listing_id uuid, owner_id uuid, resonance double precision, rent_cents integer, city text, score double precision,
  budget_fit double precision, geo_fit double precision, timing_fit double precision, lifestyle_fit double precision, chart_fit double precision)
language sql stable security definer set search_path = public as $$
  with me as (
    select p.id,
           coalesce(s.search_lat, p.home_geocell_lat::double precision) as lat,
           case when s.search_lat is not null then s.search_lng else p.home_geocell_lng::double precision end as lng,
           s.search_radius_m, s.budget_min_cents, s.budget_max_cents, s.move_in_from, s.preferences as prefs,
           mp.housing_chart_opt_in as charts, mp.natal_chart as chart,
           public.housing_safe_date(mp.birth_data->>'date') as birth
    from public.profiles p
    left join public.housing_seeker_profiles s on s.profile_id = p.id
    left join public.member_match_prefs mp on mp.profile_id = p.id
    where p.auth_user_id = auth.uid()
  ),
  gate as (select 1 from public.resonance_consent c join me on me.id = c.profile_id where c.opted_in = true),
  neighbors as (select n.profile_id as owner_id, n.similarity from me, lateral public.resonance_neighbors(me.id, 100) n)
  select l.id, l.owner_profile_id, coalesce(nb.similarity, 0), h.rent_cents, l.city,
    public.housing_match_score(coalesce(nb.similarity, 0), f.budget_fit, f.geo_fit, f.timing_fit, f.lifestyle_fit, f.chart) as score,
    f.budget_fit, f.geo_fit, f.timing_fit,
    -- The lister's own habits, so banded as it is between two seekers.
    (case when f.lifestyle_fit >= 0.75 then 1.0 when f.lifestyle_fit >= 0.40 then 0.5 else 0.0 end)::double precision,
    public.housing_chart_band(f.chart)
  from public.listings l
  join public.housing_listings h on h.listing_id = l.id and h.listing_type in ('roommate', 'roommate_wanted')
  cross join me
  join public.resonance_consent oc
    on oc.profile_id = l.owner_profile_id and oc.opted_in = true and coalesce(oc.opted_out_as_target, false) = false
  left join neighbors nb on nb.owner_id = l.owner_profile_id
  left join public.housing_seeker_profiles os on os.profile_id = l.owner_profile_id
  left join public.member_match_prefs omp on omp.profile_id = l.owner_profile_id
  cross join lateral (
    select
      (case
         when me.budget_max_cents is null or h.rent_cents is null then 0.5
         when h.rent_cents <= me.budget_max_cents and (me.budget_min_cents is null or h.rent_cents >= me.budget_min_cents) then 1.0
         when h.rent_cents <= me.budget_max_cents then 0.8
         else 0.0 end)::double precision as budget_fit,
      public.housing_area_fit(public.housing_distance_m(me.lat, me.lng,
        round(l.latitude::numeric, case when h.address_precision = 'city' then 1 else 2 end)::double precision,
        round(l.longitude::numeric, case when h.address_precision = 'city' then 1 else 2 end)::double precision), me.search_radius_m) as geo_fit,
      (case
         when h.available_from is null or me.move_in_from is null then 0.5
         else greatest(0, 1 - least(1, abs(h.available_from - me.move_in_from) / 60.0)) end)::double precision as timing_fit,
      public.housing_lifestyle_agreement(me.prefs, os.preferences) as lifestyle_fit,
      (case
         when me.charts and omp.housing_chart_opt_in and h.room_type is distinct from 'entire_place'
              and coalesce(me.prefs->>'arrangement', 'shared') <> 'private'
           then public.housing_chart_term(me.chart, omp.natal_chart, me.birth, public.housing_safe_date(omp.birth_data->>'date'))
         end) as chart
  ) f
  where exists (select 1 from gate) and l.vertical = 'housing' and l.status = 'active' and l.owner_profile_id is distinct from me.id
  order by score desc, l.id
  limit greatest(1, least(100, coalesce(_limit, 20)));
$$;
revoke execute on function public.housing_match_candidates(integer) from public, anon;
grant execute on function public.housing_match_candidates(integer) to authenticated;
comment on function public.housing_match_candidates(int) is
  'Consent-gated: rooms ranked for the caller on the area and distance they searched. Charts count only when both people turned housing_chart_opt_in on; only a band comes back.';

-- ── People looking, ranked for the caller. Symmetric. ────────────────────────

drop function if exists public.housing_roommate_matches(int);
create function public.housing_roommate_matches(_limit int default 20)
returns table (profile_id uuid, resonance double precision, city text, score double precision,
  budget_fit double precision, geo_fit double precision, timing_fit double precision, lifestyle_fit double precision, chart_fit double precision)
language sql stable security definer set search_path = public as $$
  with me as (
    select p.id, s.budget_min_cents, s.budget_max_cents, s.move_in_from, s.search_lat, s.search_lng, s.search_radius_m, s.preferences as prefs,
           mp.housing_chart_opt_in as charts, mp.natal_chart as chart,
           public.housing_safe_date(mp.birth_data->>'date') as birth
    from public.profiles p
    join public.housing_seeker_profiles s on s.profile_id = p.id
    left join public.member_match_prefs mp on mp.profile_id = p.id
    where p.auth_user_id = auth.uid()
  ),
  gate as (select 1 from public.resonance_consent c join me on me.id = c.profile_id where c.opted_in = true),
  neighbors as (select n.profile_id, n.similarity from me, lateral public.resonance_neighbors(me.id, 100) n)
  select o.profile_id, coalesce(nb.similarity, 0), o.search_city,
    public.housing_match_score(coalesce(nb.similarity, 0), f.budget_fit, f.geo_fit, f.timing_fit, f.lifestyle_fit, f.chart) as score,
    -- Withheld: a member could change their own answers to work out another seeker's budget, place and date (ADR-863).
    null::double precision, null::double precision, null::double precision,
    (case when f.lifestyle_fit >= 0.75 then 1.0 when f.lifestyle_fit >= 0.40 then 0.5 else 0.0 end)::double precision,
    public.housing_chart_band(f.chart)
  from public.housing_seeker_profiles o
  cross join me
  join public.resonance_consent oc
    on oc.profile_id = o.profile_id and oc.opted_in = true and coalesce(oc.opted_out_as_target, false) = false
  left join neighbors nb on nb.profile_id = o.profile_id
  left join public.member_match_prefs omp on omp.profile_id = o.profile_id
  cross join lateral (
    select
      (case
         when me.budget_max_cents is null or o.budget_max_cents is null then 0.5
         when greatest(coalesce(me.budget_min_cents, 0), coalesce(o.budget_min_cents, 0)) <= least(me.budget_max_cents, o.budget_max_cents) then 1.0
         else 0.0 end)::double precision as budget_fit,
      public.housing_area_fit(public.housing_distance_m(
        round(me.search_lat::numeric, 2)::double precision, round(me.search_lng::numeric, 2)::double precision,
        round(o.search_lat::numeric, 2)::double precision, round(o.search_lng::numeric, 2)::double precision),
        least(me.search_radius_m, o.search_radius_m)) as geo_fit,
      (case
         when me.move_in_from is null or o.move_in_from is null then 0.5
         else greatest(0, 1 - least(1, abs(o.move_in_from - me.move_in_from) / 60.0)) end)::double precision as timing_fit,
      public.housing_lifestyle_agreement(me.prefs, o.preferences) as lifestyle_fit,
      (case
         when me.charts and omp.housing_chart_opt_in
              and coalesce(me.prefs->>'arrangement', 'shared') <> 'private' and coalesce(o.preferences->>'arrangement', 'shared') <> 'private'
           then public.housing_chart_term(me.chart, omp.natal_chart, me.birth, public.housing_safe_date(omp.birth_data->>'date'))
         end) as chart
  ) f
  where exists (select 1 from gate) and o.active = true and o.profile_id is distinct from me.id
  order by score desc, o.profile_id
  limit greatest(1, least(100, coalesce(_limit, 20)));
$$;
revoke execute on function public.housing_roommate_matches(integer) from public, anon;
grant execute on function public.housing_roommate_matches(integer) to authenticated;
comment on function public.housing_roommate_matches(int) is
  'Consent-gated: other seekers ranked for the caller. Budget, area and timing are withheld (ADR-863); lifestyle and charts come back as bands, charts only when both people turned housing_chart_opt_in on.';

-- ── Who fits a room, for the member who listed it ────────────────────────────

create or replace function public.housing_room_seekers(_listing_id uuid, _limit int default 20)
returns table (profile_id uuid, resonance double precision, city text, score double precision, lifestyle_fit double precision, chart_fit double precision)
language sql stable security definer set search_path = public as $$
  with room as (
    select p.id as owner_id, h.rent_cents, h.available_from, h.room_type,
           round(l.latitude::numeric, case when h.address_precision = 'city' then 1 else 2 end)::double precision as lat,
           round(l.longitude::numeric, case when h.address_precision = 'city' then 1 else 2 end)::double precision as lng,
           s.preferences as prefs, mp.housing_chart_opt_in as charts, mp.natal_chart as chart,
           public.housing_safe_date(mp.birth_data->>'date') as birth
    from public.profiles p
    join public.listings l on l.owner_profile_id = p.id and l.id = _listing_id and l.vertical = 'housing' and l.status = 'active'
    join public.housing_listings h on h.listing_id = l.id and h.listing_type in ('roommate', 'roommate_wanted')
    join public.resonance_consent c on c.profile_id = p.id and c.opted_in = true
    left join public.housing_seeker_profiles s on s.profile_id = p.id
    left join public.member_match_prefs mp on mp.profile_id = p.id
    where p.auth_user_id = auth.uid()
  ),
  neighbors as (select n.profile_id, n.similarity from room, lateral public.resonance_neighbors(room.owner_id, 100) n)
  select o.profile_id, coalesce(nb.similarity, 0), o.search_city,
    public.housing_match_score(coalesce(nb.similarity, 0), f.budget_fit, f.geo_fit, f.timing_fit, f.lifestyle_fit, f.chart) as score,
    (case when f.lifestyle_fit >= 0.75 then 1.0 when f.lifestyle_fit >= 0.40 then 0.5 else 0.0 end)::double precision,
    public.housing_chart_band(f.chart)
  from public.housing_seeker_profiles o
  cross join room
  join public.resonance_consent oc
    on oc.profile_id = o.profile_id and oc.opted_in = true and coalesce(oc.opted_out_as_target, false) = false
  left join neighbors nb on nb.profile_id = o.profile_id
  left join public.member_match_prefs omp on omp.profile_id = o.profile_id
  cross join lateral (
    select
      (case
         when o.budget_max_cents is null or room.rent_cents is null then 0.5
         when room.rent_cents <= o.budget_max_cents and (o.budget_min_cents is null or room.rent_cents >= o.budget_min_cents) then 1.0
         when room.rent_cents <= o.budget_max_cents then 0.8
         else 0.0 end)::double precision as budget_fit,
      public.housing_area_fit(public.housing_distance_m(o.search_lat, o.search_lng, room.lat, room.lng), o.search_radius_m) as geo_fit,
      (case
         when room.available_from is null or o.move_in_from is null then 0.5
         else greatest(0, 1 - least(1, abs(room.available_from - o.move_in_from) / 60.0)) end)::double precision as timing_fit,
      public.housing_lifestyle_agreement(room.prefs, o.preferences) as lifestyle_fit,
      (case
         when room.charts and omp.housing_chart_opt_in and room.room_type is distinct from 'entire_place'
              and coalesce(o.preferences->>'arrangement', 'shared') <> 'private'
           then public.housing_chart_term(room.chart, omp.natal_chart, room.birth, public.housing_safe_date(omp.birth_data->>'date'))
         end) as chart
  ) f
  where o.active = true and o.profile_id is distinct from room.owner_id
  order by score desc, o.profile_id
  limit greatest(1, least(100, coalesce(_limit, 20)));
$$;
revoke execute on function public.housing_room_seekers(uuid, integer) from public, anon;
grant execute on function public.housing_room_seekers(uuid, integer) to authenticated;
comment on function public.housing_room_seekers(uuid, int) is
  'Consent-gated: members looking for a place, ranked against one active room the caller listed. Empty for anyone else''s listing. A score, a city and bands only.';

-- ── A seeker hears about a new room ──────────────────────────────────────────

alter table public.housing_match_alerts drop constraint if exists housing_match_alerts_kind_check;
alter table public.housing_match_alerts add constraint housing_match_alerts_kind_check check (kind in ('seeker', 'listing', 'room'));

-- ── Saved Classifieds ────────────────────────────────────────────────────────

create table if not exists public.market_listing_saves (
  profile_id uuid not null references public.profiles(id) on delete cascade,
  listing_id uuid not null references public.market_listings(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (profile_id, listing_id)
);
create index if not exists market_listing_saves_listing_idx on public.market_listing_saves (listing_id);
comment on table public.market_listing_saves is 'A Classifieds listing a member saved. Private to that member.';
alter table public.market_listing_saves enable row level security;
revoke all on table public.market_listing_saves from public, anon, authenticated;
grant select, insert, delete on table public.market_listing_saves to authenticated;
grant all on table public.market_listing_saves to service_role;
drop policy if exists market_listing_saves_self on public.market_listing_saves;
create policy market_listing_saves_self on public.market_listing_saves
  for all using (profile_id = (select private.get_my_profile_id())) with check (profile_id = (select private.get_my_profile_id()));

commit;
