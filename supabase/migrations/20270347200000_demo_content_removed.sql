-- LIVE-2642: the demo content system is gone (owner ask 2026-12-01: "Remove the demo content setting
-- from menu and the entire demo content functionality from the admin settings and database").
--
-- Production on 2026-12-01: platform_flags.demo_mode = false, zero demo rows in circles, events, hubs,
-- listings, market_listings, posts, practices, profiles and quests. The only demo rows are four
-- platform store products (Frequency Logo Tee, Enamel Pin Set, Field Tote Bag, Sticker Pack), which the
-- owner OK'd deleting. The code stopped reading is_demo in LIVE-2636..LIVE-2641.
--
-- History: this first ran on 2026-12-01 as 20270346760000, before the code that stopped reading
-- is_demo had shipped. A stopgap put empty is_demo columns and the demo_mode row back and removed
-- that ledger row. This version runs after LIVE-2636..LIVE-2641 are live: the function rewrites find
-- nothing left to replace, and the rows, the flag, the indexes and the columns go again.
--
-- Order matters. Every reader of is_demo is rewritten first (13 functions, one view, one partial
-- index), then the rows, the flag and the indexes go, then the columns. The function rewrites are
-- exact string replacements on the live definition, so nothing else in a body changes; a final
-- assertion fails the whole migration if any function or view in public still names is_demo.
-- Additive in spirit and idempotent: a second run finds nothing to replace and nothing to drop.
-- ops_backup.* snapshot tables keep their is_demo column on purpose (they are frozen copies).

begin;

-- 1. Function bodies. Each pair is (function, exact old text, new text).
create temporary table _demo_edits (fn text, old text, new text, ord int) on commit drop;
insert into _demo_edits values
  ('circles_near',                    'where c.is_demo = false',                          'where true', 1),
  ('member_engagement_stats',         'where coalesce(p.is_demo, false) = false',         'where true', 1),
  ('density_by_city',                 E'\n      and  e.is_demo = false',                 '', 1),
  ('public_event_by_slug',            E'\n    and  e.is_demo = false',                   '', 1),
  ('public_events',                   E'\n    and  e.is_demo = false',                   '', 1),
  ('space_public_calendar_feed',      E'\n    and  e.is_demo = false',                   '', 1),
  ('public_organizer_handles',        E'\n    and  e.is_demo = false',                   '', 1),
  ('public_organizer_handles',        E'\n    and  p.is_demo = false',                   '', 2),
  ('public_organizer_events',         E'\n        -- discovery/crawl reads hard-exclude demo content.\n        and e.is_demo = false', '', 1),
  ('public_organizer_events',         E'\n    and  p.is_demo = false',                   '', 2),
  ('refresh_resonance_density_cells', E'\n      and coalesce(is_demo, false) = false',   '', 1),
  ('guard_profile_privileged_columns', E'\n  or new.is_demo                        is distinct from old.is_demo', '', 1),
  -- The three post feeds also return is_demo, so their result type changes (drop and recreate).
  ('feed_for_viewer',        'media_urls text[], is_demo boolean, ', 'media_urls text[], ', 1),
  ('feed_for_viewer',        'p.media_urls, p.is_demo, p.reaction_count', 'p.media_urls, p.reaction_count', 2),
  ('feed_for_viewer',        E'\n    and (not p.is_demo or coalesce((select value from platform_flags where key = ''demo_mode''), true))', '', 3),
  ('feed_for_viewer',        E'\n      or p.is_demo', '', 4),
  ('scoped_feed_for_viewer', 'media_urls text[], is_demo boolean, ', 'media_urls text[], ', 1),
  ('scoped_feed_for_viewer', 'p.media_urls, p.is_demo, p.reaction_count', 'p.media_urls, p.reaction_count', 2),
  ('scoped_feed_for_viewer', E'\n    and (not p.is_demo or coalesce((select value from platform_flags where key = ''demo_mode''), true))', '', 3),
  ('scoped_feed_for_viewer', E'\n      or p.is_demo', '', 4),
  ('space_wall_feed',        'media_urls text[], is_demo boolean, ', 'media_urls text[], ', 1),
  ('space_wall_feed',        'p.media_urls, p.is_demo, p.reaction_count', 'p.media_urls, p.reaction_count', 2);

do $demo$
declare
  f record;
  e record;
  def text;
  next_def text;
  acl aclitem[];
  g record;
  reshaped boolean;
begin
  for f in
    select p.oid, p.proname, p.oid::regprocedure::text as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (select distinct fn from _demo_edits)
      and p.prosrc ~ 'is_demo'
  loop
    def := pg_get_functiondef(f.oid);
    next_def := def;
    for e in select old, new from _demo_edits where fn = f.proname order by ord loop
      if position(e.old in next_def) = 0 then
        raise exception 'demo removal: % no longer contains the expected text %', f.proname, e.old;
      end if;
      next_def := replace(next_def, e.old, e.new);
    end loop;

    reshaped := position('is_demo boolean' in def) > 0;
    if reshaped then
      -- A result type cannot change in place. Keep the grants, drop, recreate, put them back.
      select p.proacl into acl from pg_proc p where p.oid = f.oid;
      execute format('drop function %s', f.sig);
      execute next_def;
      execute format('revoke all on function %s from public, anon, authenticated, service_role', f.sig);
      for g in select * from aclexplode(acl) loop
        if g.privilege_type = 'EXECUTE' then
          execute format('grant execute on function %s to %s', f.sig,
            case when g.grantee = 0 then 'public' else quote_ident(pg_get_userbyid(g.grantee)) end);
        end if;
      end loop;
    else
      execute next_def;
    end if;
  end loop;
end
$demo$;

-- 2. practices_ranked selects p.is_demo mid-list, so it is rebuilt without it. Same grants as today:
--    owner plus service_role only, security_invoker on.
drop view if exists public.practices_ranked;
create view public.practices_ranked with (security_invoker = true) as
 SELECT p.id,
    p.title,
    p.description,
    p.created_by,
    p.is_public,
    p.created_at,
    p.category,
    p.icon,
    p.summary,
    p.header_image,
    p.body,
    p.cadence,
    p.reward_zaps,
    p.reward_note,
    p.domain_id,
    p.status,
    p.reviewed_by,
    p.reviewed_at,
    p.subcategory_id,
    p.embedding,
    p.is_template,
    p.featured_at,
    p.weight_class,
    COALESCE(a.adopters, 0::bigint) AS adopters,
    COALESCE(l.logs_30d, 0::bigint) AS logs_30d,
    COALESCE(l.logs_total, 0::bigint) AS logs_total,
    COALESCE(l.logs_30d, 0::bigint) * 3 + COALESCE(a.adopters, 0::bigint) * 2 + COALESCE(l.logs_total, 0::bigint) AS score,
    p.focus_details,
    p.duration_min,
    p.uses_timer,
    p.secondary_domain_id,
    p.primary_pct,
    p.remixed_from,
    p.root_practice_id
   FROM practices p
     LEFT JOIN ( SELECT member_practices.practice_id,
            count(*) AS adopters
           FROM member_practices
          WHERE member_practices.active = true
          GROUP BY member_practices.practice_id) a ON a.practice_id = p.id
     LEFT JOIN ( SELECT practice_logs.practice_id,
            count(*) FILTER (WHERE practice_logs.logged_for >= (CURRENT_DATE - 30)) AS logs_30d,
            count(*) AS logs_total
           FROM practice_logs
          GROUP BY practice_logs.practice_id) l ON l.practice_id = p.id;
revoke all on public.practices_ranked from public, anon, authenticated;
grant all on public.practices_ranked to service_role;

-- 3. The public_events snapshot index carried `is_demo = false` in its predicate. Rebuild it on the
--    same shape without it, under the same name, so public_events keeps its plan.
drop index if exists public.events_public_events_snapshot_idx;
create index if not exists events_public_events_snapshot_idx on public.events using btree (starts_at, id)
  where status = 'published' and is_cancelled = false and removed_at is null and visibility = 'public';

-- 4. Nothing in public may still read is_demo before the columns go.
do $check$
declare
  left_over text;
begin
  select string_agg(p.proname, ', ') into left_over
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prosrc ~ 'is_demo|demo_mode';
  if left_over is not null then
    raise exception 'demo removal: functions still read is_demo or demo_mode: %', left_over;
  end if;
  select string_agg(viewname, ', ') into left_over
  from pg_views where schemaname = 'public' and definition ~ 'is_demo';
  if left_over is not null then
    raise exception 'demo removal: views still read is_demo: %', left_over;
  end if;
end
$check$;

-- 5. The rows, the switch and the partial indexes.
do $rows$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'commerce_products' and column_name = 'is_demo') then
    execute 'delete from public.commerce_products where is_demo = true';
  end if;
end
$rows$;
delete from public.platform_flags where key = 'demo_mode';

drop index if exists public.commerce_products_demo_idx;
drop index if exists public.listings_demo_idx;
drop index if exists public.idx_practices_is_demo;
drop index if exists public.idx_circles_is_demo;
drop index if exists public.idx_events_is_demo;
drop index if exists public.idx_posts_is_demo;
drop index if exists public.idx_profiles_is_demo;
drop index if exists public.hubs_is_demo_idx;
drop index if exists public.market_listings_demo_idx;

-- 6. The columns. No CASCADE: if anything unexpected still depends on one, the migration stops here.
alter table public.circles          drop column if exists is_demo;
alter table public.commerce_products drop column if exists is_demo;
alter table public.events           drop column if exists is_demo;
alter table public.hubs             drop column if exists is_demo;
alter table public.listings         drop column if exists is_demo;
alter table public.market_listings  drop column if exists is_demo;
alter table public.posts            drop column if exists is_demo;
alter table public.practices        drop column if exists is_demo;
alter table public.profiles         drop column if exists is_demo;
alter table public.quests           drop column if exists is_demo;

commit;
