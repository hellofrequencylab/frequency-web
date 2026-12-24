-- Path A, Calendar, second step. APPLY ONLY AFTER the code that calls the five-argument
-- split_calendar_series (20270404160000) is live: from here the old form refuses.
-- The old signature fails safely for clients with an open, unversioned draft.
-- Rollback: restore the four-argument definition from 20270345008800.

-- A PostgREST caller must supply the revision as its own argument. In particular,
-- no JSON key can opt a caller out of the check or claim a fresher snapshot.
create or replace function public.split_calendar_series(
  p_space_id uuid,
  p_entry_id uuid,
  p_day date,
  p_override jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception using errcode = 'FQ409', message = 'split_calendar_series: revision required';
end;
$$;

comment on function public.split_calendar_series(uuid, uuid, date, jsonb) is
  'Compatibility response for old calendar clients. No write without a revision.';

revoke all on function public.split_calendar_series(uuid, uuid, date, jsonb) from public;
revoke all on function public.split_calendar_series(uuid, uuid, date, jsonb) from anon;
revoke all on function public.split_calendar_series(uuid, uuid, date, jsonb) from authenticated;
grant execute on function public.split_calendar_series(uuid, uuid, date, jsonb) to authenticated;
