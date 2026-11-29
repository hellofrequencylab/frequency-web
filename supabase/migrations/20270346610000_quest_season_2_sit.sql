-- =============================================================================
-- Quest Season 2 "Sit": winter solstice 2026 to spring equinox 2027 (SCAN-1392).
--
-- Owner ruling 2026-11-29: Season 2 opens on the winter solstice, 21 Dec 2026, and runs to the
-- spring equinox. This migration only SCHEDULES it. Nothing changes for members today:
--   1. Season 2 "Sit" is a 'scheduled' seasons row (go-live 2026-12-21 08:00Z = midnight Pacific,
--      end 2027-03-20 07:00Z = midnight Pacific on the equinox).
--   2. Its Quest is a 'scheduled' quests row, so no reader (they read status 'active') shows it yet.
--   3. Three official Journeys (Mind, then Body, then Spirit, ~4 weeks each) built from the system
--      practice library, each capped by one Expression Challenge (season 2).
--   4. The two standalone courses that were hung on Season 1's Quest (Hearts on Fire, Come Home)
--      are taken off it, so the rollover's 7-day grace never caps their windows.
--
-- The rollover itself is code: the season-go-live cron (lib/seasons.ts promoteDueScheduledSeasons)
-- closes Season 1 through reset_season() once Season 2 is due, promotes Season 2, archives Season
-- 1's Quest (its official Journeys keep 7 days of grace) and opens this Quest.
--
-- Additive and idempotent: upserts by natural key (season_number, quests.slug, journey slug,
-- (season, slug)); items insert WHERE NOT EXISTS. Re-running changes nothing. A practice missing
-- from the library is skipped, never created.
-- ROLLBACK (before Dec 21 only): delete from season_challenges where season = 2;
--   delete from journey_plans where slug in ('sit-mind','sit-body','sit-spirit');
--   delete from quests where slug = 'season-quest-2'; delete from seasons where season_number = 2 and status = 'scheduled';
-- =============================================================================

begin;

-- 1. Season 2 "Sit" (scheduled) ------------------------------------------------
insert into public.seasons (season_number, name, theme, starts_at, ends_at, status)
values (
  2,
  'Sit',
  'Winter is for settling in. Slow your mornings, keep your body moving, and stay close to your people until spring.',
  '2026-12-21T08:00:00Z',
  '2027-03-20T07:00:00Z',
  'scheduled'
)
on conflict (season_number) do update set
  name      = excluded.name,
  theme     = excluded.theme,
  starts_at = excluded.starts_at,
  ends_at   = excluded.ends_at
where public.seasons.status = 'scheduled';

-- 2. Its Quest (scheduled until the rollover opens it) -------------------------
insert into public.quests (slug, season, name, description, emoji, accent, sort_order, status, is_demo)
values (
  'season-quest-2', 2, 'Sit',
  'Three Journeys for the winter: Mind, then Body, then Spirit. Finish one, earn its Trophy. Finish all three for the season''s Certificate.',
  '🕯️', 'indigo', 0, 'scheduled', false
)
on conflict (slug) do update set
  season      = excluded.season,
  name        = excluded.name,
  description = excluded.description,
  emoji       = excluded.emoji,
  accent      = excluded.accent
where public.quests.status = 'scheduled';

-- 3-4. Journeys, practice items, capstones -------------------------------------
create or replace function pg_temp.wire_practice(p_plan uuid, p_title text, p_sort int)
returns void language plpgsql as $$
declare
  v_prac uuid;
  v_dom  uuid;
begin
  select id, domain_id into v_prac, v_dom
  from public.practices
  where title = p_title and created_by is null
  order by created_at
  limit 1;
  if v_prac is null then
    raise notice 'quest season 2: practice % not in the library, skipped', p_title;
    return;
  end if;
  insert into public.journey_plan_items (plan_id, practice_id, domain_id, block_type, sort_order)
  select p_plan, v_prac, v_dom, 'practice', p_sort
  where not exists (
    select 1 from public.journey_plan_items where plan_id = p_plan and practice_id = v_prac
  );
end;
$$;

create or replace function pg_temp.seed_journey(
  p_quest uuid, p_slug text, p_title text, p_summary text, p_emoji text, p_accent text,
  p_starts timestamptz, p_ends timestamptz
) returns uuid language plpgsql as $$
declare
  v_id uuid;
begin
  insert into public.journey_plans (
    slug, title, summary, visibility, official, ranked_eligible, quest_id, status,
    accent, emoji, completion_gems, window_starts_at, window_ends_at, published_at
  ) values (
    p_slug, p_title, p_summary, 'public', true, true, p_quest, 'approved',
    p_accent, p_emoji, 30, p_starts, p_ends, now()
  )
  on conflict (slug) do nothing;
  select id into v_id from public.journey_plans where slug = p_slug;
  return v_id;
end;
$$;

create or replace function pg_temp.seed_capstone(
  p_plan uuid, p_slug text, p_name text, p_description text, p_journey_slug text, p_sort int
) returns void language plpgsql as $$
begin
  insert into public.season_challenges (
    season, slug, name, description, category, difficulty, criteria, target,
    zaps_reward, sort_order, is_active, journey_id
  ) values (
    2, p_slug, p_name, p_description, 'special', 'hard',
    jsonb_build_object('type', 'expression', 'journey_slug', p_journey_slug),
    1, 50, p_sort, true, p_plan
  )
  on conflict (season, slug) do nothing;
end;
$$;

do $$
declare
  v_quest uuid;
  v_mind  uuid;
  v_body  uuid;
  v_spirit uuid;
begin
  select id into v_quest from public.quests where slug = 'season-quest-2';

  -- Mind: weeks 1-4 (Dec 21 to Jan 18)
  v_mind := pg_temp.seed_journey(v_quest, 'sit-mind', 'Quiet Mornings',
    'Start the day before the screen does. Three short morning practices that settle your head before the noise gets in.',
    '🧠', 'indigo', '2026-12-21T08:00:00Z', '2027-01-18T08:00:00Z');
  perform pg_temp.wire_practice(v_mind, 'Morning Stillness', 1);
  perform pg_temp.wire_practice(v_mind, 'Screen-Free Morning', 2);
  perform pg_temp.wire_practice(v_mind, 'Signal Journal', 3);
  perform pg_temp.seed_capstone(v_mind, 'express-sit-mind', 'Express: Quiet Mornings',
    'Share one thing your quiet mornings changed. Say it at a Circle, or post it solo online.', 'sit-mind', 20);

  -- Body: weeks 5-8 (Jan 18 to Feb 15)
  v_body := pg_temp.seed_journey(v_quest, 'sit-body', 'Keep Moving',
    'Winter makes it easy to stop. Walk, stretch and find the daylight so your body keeps its footing until spring.',
    '🔋', 'jade', '2027-01-18T08:00:00Z', '2027-02-15T08:00:00Z');
  perform pg_temp.wire_practice(v_body, 'Daily Walk', 1);
  perform pg_temp.wire_practice(v_body, 'Morning Movement', 2);
  perform pg_temp.wire_practice(v_body, 'Morning Sunlight', 3);
  perform pg_temp.seed_capstone(v_body, 'express-sit-body', 'Express: Keep Moving',
    'Show where moving took you this winter. Bring it to a Circle, or post it solo online.', 'sit-body', 21);

  -- Spirit: weeks 9-13 (Feb 15 to the equinox)
  v_spirit := pg_temp.seed_journey(v_quest, 'sit-spirit', 'Stay Close',
    'Stay close to the people around you. Listen well, say thanks, give a little, and close the day on purpose.',
    '🧘', 'plum', '2027-02-15T08:00:00Z', '2027-03-20T07:00:00Z');
  perform pg_temp.wire_practice(v_spirit, 'Felt Gratitude', 1);
  perform pg_temp.wire_practice(v_spirit, 'Deep Listening', 2);
  perform pg_temp.wire_practice(v_spirit, 'Act of Service', 3);
  perform pg_temp.wire_practice(v_spirit, 'Evening Reflection', 4);
  perform pg_temp.seed_capstone(v_spirit, 'express-sit-spirit', 'Express: Stay Close',
    'Tell someone what this winter gave you. Say it at a Circle, or post it solo online.', 'sit-spirit', 22);
end;
$$;

-- 5. Standalone courses off Season 1's Quest ------------------------------------
update public.journey_plans
set quest_id = null
where slug in ('heart-on-fire', 'come-home-t60r32')
  and quest_id = (select id from public.quests where slug = 'season-quest-1');

commit;
