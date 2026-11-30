-- CLIENT PLAN STAGES (SCAN-1405, four places plan, ADR-1994).
-- A client Plan (target_kind = 'client', SCAN-1388) is a project for someone who already bought, so
-- it never walks the event steps (pencil, plan, production): there is nothing to pencil and nothing to
-- publish. It moves Setup, Launch, Running, Done instead. Per the layer's own rule (a later need is a
-- value on an existing column, never a new table) this adds FOUR values to the `stage` check:
--   client_setup, client_launch, client_running, client_done.
-- The prefix keeps them apart from the event steps, so nothing that reads an event stage can mistake
-- one for its own.
--
-- The event RPC `transition_space_plan_stage` is unchanged and still knows only the event steps: the
-- app writes a client stage with a plain update scoped to target_kind = 'client'
-- (lib/calendar/plans-store.ts setClientPlanStageRow). Existing client Plans keep their stored 'plan'
-- and read as Setup in the app, so no row is rewritten here.
--
-- RLS is unchanged: a client stage is a value on an existing column of an existing row.
--
-- House style: additive + idempotent (the constraint is dropped IF EXISTS and re-created under the
-- name Postgres gave the inline check, space_plans_stage_check). Rollback: move any client_* row back
-- to 'plan', then re-add the check with the three event values only.

alter table public.space_plans
  drop constraint if exists space_plans_stage_check;

alter table public.space_plans
  add constraint space_plans_stage_check
  check (stage in (
    'pencil', 'plan', 'production',
    'client_setup', 'client_launch', 'client_running', 'client_done'
  ));

comment on column public.space_plans.stage is
  'pencil | plan | production for every Plan; client_setup | client_launch | client_running | client_done for a client Plan (SCAN-1405). A someday Plan with no dates is plan.';
