-- MINDMAP TO CALENDAR: one to-do per branch, in the Space the member chose. PROPOSAL: a local draft, applied
-- to no real database. Closes the request in lib/mindmap-studio/task-handoff.ts ("REQUEST FOR PATH A").
--
-- A member reviews the branches of a saved map and sends one as a to-do. The to-do itself is an ordinary
-- crm_tasks row (the table every Calendar to-do lives in), in the Space the member picked. This table is the
-- receipt beside it: which hand-off key made which to-do, for whom, and the reference only the sender can
-- resolve (lib/mindmap-studio/task-handoff.ts, resolveTaskSource). It never holds the map, its notes or its
-- links.
--
-- WHAT THE DATABASE HOLDS
--   * One to-do per key. receive_mindmap_task takes a transaction lock on the key, so a retry, a second tab
--     or two presses at once all get the first to-do back and nothing is added twice.
--   * A key belongs to the member who first used it. Another member presenting it is refused (42501).
--   * The to-do outlives its source. Deleting the to-do removes its receipt (cascade). Erasing the member
--     keeps the Space's to-do, forgets who sent it and forgets the reference: the receipt is stamped
--     detached_at and source_ref is cleared by a trigger, so nothing of the member's stays on the row.
--   * A removed map or branch changes nothing here. The to-do stays, and the reader in
--     lib/calendar/mindmap-task-source.ts answers "detached" because the reference no longer resolves.
--
-- WHO MAY CALL: the service role only, from lib/crm/tasks.ts, after lib/calendar/mindmap-tasks.ts has
-- re-read the caller's Team seat and Calendar access on the chosen Space. The functions do not decide
-- authority; they hold the one-per-key rule.
--
-- Additive and idempotent. Needs crm_tasks (20261169000000).
-- ROLLBACK:
--   drop function if exists public.remove_mindmap_task(text, uuid);
--   drop function if exists public.receive_mindmap_task(text, uuid, uuid, text, text);
--   drop table if exists public.mindmap_task_handoffs;
--   drop function if exists public.mindmap_task_handoffs_forget_sender();
--   (to-dos already created stay in crm_tasks as ordinary to-dos)

begin;

create table if not exists public.mindmap_task_handoffs (
  handoff_key text primary key check (handoff_key ~ '^[a-f0-9]{64}$'),
  task_id     uuid not null references public.crm_tasks(id) on delete cascade,
  space_id    uuid not null references public.spaces(id) on delete cascade,
  -- The sender. Null once their account is erased; the to-do stays with the Space.
  profile_id  uuid references public.profiles(id) on delete set null,
  -- 'mindmap-studio:<map id>:<branch id>'. Opens nothing by itself; only the sender can resolve it.
  source_ref  text check (source_ref is null or length(source_ref) <= 120),
  detached_at timestamptz,
  created_at  timestamptz not null default now()
);
create unique index if not exists mindmap_task_handoffs_task_id_key on public.mindmap_task_handoffs (task_id);
create index if not exists mindmap_task_handoffs_space_id_idx on public.mindmap_task_handoffs (space_id);
create index if not exists mindmap_task_handoffs_profile_id_idx on public.mindmap_task_handoffs (profile_id) where profile_id is not null;

alter table public.mindmap_task_handoffs enable row level security;
revoke all on table public.mindmap_task_handoffs from public;
revoke all on table public.mindmap_task_handoffs from anon, authenticated;
grant select, insert, update, delete on public.mindmap_task_handoffs to service_role;
comment on table public.mindmap_task_handoffs is
  'Mindmap Studio to Calendar: the receipt beside each to-do a member sent from a map branch. One row per hand-off key, so a repeat makes no second to-do. Service-role only (RLS on, no policy).';

-- When the sender goes (account erasure sets profile_id to null), forget the reference with them.
create or replace function public.mindmap_task_handoffs_forget_sender()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.profile_id is null and old.profile_id is not null then
    new.source_ref := null;
    new.detached_at := coalesce(new.detached_at, now());
  end if;
  return new;
end $$;
revoke all on function public.mindmap_task_handoffs_forget_sender() from public, anon, authenticated;

drop trigger if exists mindmap_task_handoffs_forget_sender on public.mindmap_task_handoffs;
create trigger mindmap_task_handoffs_forget_sender
  before update of profile_id on public.mindmap_task_handoffs
  for each row execute function public.mindmap_task_handoffs_forget_sender();

-- Create the to-do for a key, or hand back the one already made. One transaction, one lock per key.
create or replace function public.receive_mindmap_task(
  p_key text, p_profile uuid, p_space uuid, p_title text, p_ref text
)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  known_task uuid;
  known_profile uuid;
  new_task uuid;
  clean_title text := btrim(regexp_replace(coalesce(p_title, ''), '\s+', ' ', 'g'));
begin
  if p_key is null or p_key !~ '^[a-f0-9]{64}$' or p_profile is null or p_space is null
     or clean_title = '' or length(clean_title) > 100
     or p_ref is null or length(p_ref) > 120 then
    raise exception 'Invalid hand-off' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('mindmap_task_handoff:' || p_key, 0));
  select h.task_id, h.profile_id into known_task, known_profile
    from public.mindmap_task_handoffs h where h.handoff_key = p_key;
  if found then
    if known_profile is distinct from p_profile then
      raise exception 'Hand-off belongs to another member' using errcode = '42501';
    end if;
    return jsonb_build_object('task_id', known_task, 'created', false);
  end if;
  insert into public.crm_tasks (space_id, title, status, created_by, assignee_profile_id)
  values (p_space, clean_title, 'open', p_profile, p_profile)
  returning id into new_task;
  insert into public.mindmap_task_handoffs (handoff_key, task_id, space_id, profile_id, source_ref)
  values (p_key, new_task, p_space, p_profile, p_ref);
  return jsonb_build_object('task_id', new_task, 'created', true);
end $$;
revoke all on function public.receive_mindmap_task(text, uuid, uuid, text, text) from public;
revoke all on function public.receive_mindmap_task(text, uuid, uuid, text, text) from anon, authenticated;
grant execute on function public.receive_mindmap_task(text, uuid, uuid, text, text) to service_role;
comment on function public.receive_mindmap_task(text, uuid, uuid, text, text) is
  'Mindmap Studio to Calendar: creates one open to-do in the chosen Space for a hand-off key, or returns the to-do that key already made. Locked per key. Service-role only; the app re-reads the caller''s Calendar access first.';

-- The sender takes a to-do back. Only their own, and only while it is still open: once the team has
-- finished or snoozed it, it is the team's to remove in Calendar. Returns 'removed', 'kept' or 'missing'.
create or replace function public.remove_mindmap_task(p_key text, p_profile uuid)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  known_task uuid;
  task_status text;
begin
  if p_key is null or p_key !~ '^[a-f0-9]{64}$' or p_profile is null then
    raise exception 'Invalid hand-off' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('mindmap_task_handoff:' || p_key, 0));
  select h.task_id into known_task
    from public.mindmap_task_handoffs h where h.handoff_key = p_key and h.profile_id = p_profile;
  if not found then
    return 'missing';
  end if;
  select t.status into task_status from public.crm_tasks t where t.id = known_task for update;
  if task_status is distinct from 'open' then
    return 'kept';
  end if;
  -- The receipt goes with the to-do (on delete cascade), so the branch can be sent again later.
  delete from public.crm_tasks t where t.id = known_task;
  return 'removed';
end $$;
revoke all on function public.remove_mindmap_task(text, uuid) from public;
revoke all on function public.remove_mindmap_task(text, uuid) from anon, authenticated;
grant execute on function public.remove_mindmap_task(text, uuid) to service_role;
comment on function public.remove_mindmap_task(text, uuid) is
  'Mindmap Studio to Calendar: the sender removes a to-do they sent, while it is still open. Returns removed, kept or missing. Service-role only.';

commit;
