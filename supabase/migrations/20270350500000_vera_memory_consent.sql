-- LIVE-4554. A remembered fact can be the first row for this member. Serialize
-- consent, saves and erasure even when there is no context row to lock. Keep
-- only a random version after erasure, never an old fact or consent decision.
create table if not exists public.vera_memory_epochs (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  epoch uuid not null default gen_random_uuid()
);
alter table public.vera_memory_epochs enable row level security;
revoke all on public.vera_memory_epochs from public, anon, authenticated, service_role;
grant select on public.vera_memory_epochs to service_role;

alter table public.ai_member_context add column if not exists write_epoch uuid;

create or replace function public.guard_vera_memory_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  member_id uuid;
  latest_time timestamptz;
  allowed boolean;
  expected uuid;
begin
  if tg_op = 'DELETE' then
    member_id := old.profile_id;
    -- During account removal the parent and every version disappear together.
    if not exists (select 1 from public.profiles where id = member_id) then
      return old;
    end if;
  else
    member_id := new.profile_id;
  end if;

  -- A volatile trigger sees committed changes after the wait in READ COMMITTED.
  -- Never make a decision from an earlier transaction-wide snapshot.
  if current_setting('transaction_isolation') not in ('read committed', 'read uncommitted') then
    raise exception 'Vera memory requires a fresh consent snapshot' using errcode = '40001';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('vera-memory:' || member_id::text, 0));

  if tg_table_name = 'consent_records' or tg_op = 'DELETE' then
    insert into public.vera_memory_epochs(profile_id) values (member_id)
      on conflict (profile_id) do update set epoch = gen_random_uuid();
    if tg_op = 'DELETE' then return old; end if;
    -- created_at previously defaulted to the transaction start. Keep the
    -- append-only ledger in lock order even when a choice waited on a save.
    select max(created_at) into latest_time from public.consent_records
      where profile_id = member_id and scope = 'ai_memory';
    new.created_at := greatest(clock_timestamp(), latest_time + interval '1 millisecond');
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if old.profile_id <> new.profile_id then
      raise exception 'Cannot transfer memory' using errcode = '42501';
    end if;
    -- Privacy settings can still subtract a saved value when memory is off.
    -- Never exempt a changed digest, new fact or unrelated milestone.
    if new.summary is null and new.facts <> old.facts
      and jsonb_strip_nulls(new.facts) <@ old.facts
      and (new.milestones - 'origins') = (old.milestones - 'origins')
      and new.last_summarized_at is not distinct from old.last_summarized_at
    then
      return new;
    end if;
  end if;

  select granted into allowed from public.consent_records
    where profile_id = member_id and scope = 'ai_memory'
    order by created_at desc, granted asc limit 1;
  -- Match defaultGranted('ai_memory') only when there is no recorded choice.
  if allowed is false then
    raise exception 'Vera memory disabled' using errcode = '42501';
  end if;
  select epoch into expected from public.vera_memory_epochs where profile_id = member_id;
  if new.write_epoch is distinct from expected then
    raise exception 'Vera memory changed' using errcode = '40001';
  end if;
  return new;
end
$$;

revoke all on function public.guard_vera_memory_write() from public, anon, authenticated, service_role;

drop trigger if exists guard_vera_memory_choice on public.consent_records;
create trigger guard_vera_memory_choice before insert on public.consent_records
  for each row when (new.scope = 'ai_memory') execute function public.guard_vera_memory_write();

-- Run after row and unique-key locking. A rejected write rolls back the entire
-- statement, including ON CONFLICT DO NOTHING first saves that actually inserted.
drop trigger if exists guard_vera_memory_context on public.ai_member_context;
create trigger guard_vera_memory_context after insert or update or delete on public.ai_member_context
  for each row execute function public.guard_vera_memory_write();
