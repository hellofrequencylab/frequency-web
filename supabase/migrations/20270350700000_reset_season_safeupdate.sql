-- =============================================================================
-- reset_season() survives PostgREST's safeupdate hook (SCAN-1645).
--
-- FOUND 2026-12-21 08:00Z, at the first automatic solstice rollover (SCAN-1392): the season-go-live
-- cron called reset_season() and every run failed with "DELETE requires a WHERE clause" (sqlstate
-- 21000). PostgREST's authenticator preloads `safeupdate`, which refuses any DELETE or UPDATE with no
-- WHERE clause; SECURITY DEFINER does not unload it. The function's three UPDATEs already carry
-- `where true`, but `delete from challenge_progress;` did not, so the whole close rolled back and
-- Season 1 stayed active. Same defect class as ADR-1207 (refresh_resonance_density_cells).
--
-- The fix is that one line: `delete from challenge_progress where true;`. Everything else is the
-- production definition unchanged. CREATE OR REPLACE keeps the existing grants
-- (20261005000000 revoked anon/authenticated execute).
-- =============================================================================

create or replace function public.reset_season()
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  active_season_num integer;
  season_start timestamptz;
  r record;
  converted integer;
  challenges_done integer;
begin
  select season_number, starts_at into active_season_num, season_start from seasons where status = 'active' limit 1;
  if active_season_num is null then
    select coalesce(max(season), 0) + 1 into active_season_num from season_trophies;
  end if;
  if season_start is null then season_start := now() - interval '13 weeks'; end if;

  for r in
    select p.id, p.current_season_rank, p.current_season_zaps,
           exists (select 1 from practice_logs pl where pl.profile_id = p.id and pl.created_at >= season_start) as practiced
    from profiles p
    where p.current_season_zaps > 0
       or exists (select 1 from practice_logs pl where pl.profile_id = p.id and pl.created_at >= season_start)
  loop
    converted := floor(r.current_season_zaps / 5.0);
    select count(*) into challenges_done from challenge_progress where profile_id = r.id and completed_at is not null;
    insert into season_trophies (profile_id, season, final_rank, final_zaps, gems_converted, challenges_completed)
    values (r.id, active_season_num, r.current_season_rank::text, r.current_season_zaps, converted, challenges_done)
    on conflict (profile_id, season) do nothing;
    if converted > 0 then
      begin
        insert into reward_grants (rule_key, profile_id, reward_kind, amount, detail)
        values ('season:' || active_season_num || ':convert', r.id, 'gems', converted, 'Season ' || active_season_num || ' Zap conversion (5:1)');
        insert into gem_transactions (profile_id, action_type, amount, metadata)
        values (r.id, 'season_convert', converted, jsonb_build_object('season', active_season_num, 'rank', r.current_season_rank::text, 'zaps', r.current_season_zaps, 'rate', '5:1'));
      exception when unique_violation then null;
      end;
    end if;
    if active_season_num = 1 and r.practiced then
      insert into user_achievements (profile_id, achievement_id)
      select r.id, a.id from achievements a where a.slug = 'season-one' on conflict do nothing;
    end if;
  end loop;

  update profiles set lifetime_rank = greatest(lifetime_rank, current_season_rank) where true;
  update profiles set current_season_zaps = 0, current_season_rank = 'ghost'::season_rank_enum where true;
  update streaks set current_count = 0, last_activity_at = null, updated_at = now() where true;
  -- safeupdate (PostgREST) refuses a DELETE with no WHERE clause: keep `where true`.
  delete from challenge_progress where true;
  update seasons set status = 'ended', ends_at = coalesce(ends_at, now()) where status = 'active';
  insert into seasons (season_number, name, status, starts_at)
  values (active_season_num + 1, 'Season ' || (active_season_num + 1), 'active', now())
  on conflict (season_number) do nothing;
end;
$function$;
