-- PROJECT STATUS IS ACTIVE, DEFERRED OR DONE (owner ruling 2026-12-01 23:01Z: "Active, Deferred, Done"
-- plus an automatic Overdue; ADR-2001, LIVE-2652). Replaces the four owner-picked words of
-- 20270346900000 (on_track, at_risk, blocked, done). The Projects board's columns follow this status.
--
--   1. on_track, at_risk and blocked all become active. Production had every live project on the
--      default on_track when this was written, so nothing an owner chose is lost.
--   2. A project that was put away (archived_at set) and is not done becomes deferred: the board's
--      old Cancelled column is Deferred now (LIVE-2651), and this keeps the two reads the same.
--   3. The default is active and the check takes only the three words. Overdue is still never
--      stored: the app derives it from due_on < today and status = 'active'.
--
-- RLS is unchanged: one column's values on an existing table.
-- Rollback: drop the check, map active to on_track and deferred to on_track (archived rows keep
-- archived_at), set the default back to on_track, and re-add the four-value check.

alter table public.space_plans
  drop constraint if exists space_plans_status_check;

update public.space_plans
set status = 'active'
where status in ('on_track', 'at_risk', 'blocked');

update public.space_plans
set status = 'deferred'
where archived_at is not null
  and status <> 'done';

alter table public.space_plans
  alter column status set default 'active';

alter table public.space_plans
  add constraint space_plans_status_check
  check (status in ('active', 'deferred', 'done'));

comment on column public.space_plans.status is
  'The project''s status: active | deferred | done (owner ruling 2026-12-01 23:01Z). Overdue is derived in the app (due_on < today and status = active), never stored.';
