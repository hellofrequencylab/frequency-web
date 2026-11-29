-- space_standing gets its eighth count: people finishing a Space's FREE programs (LIVE-2591).
--
-- OWNER RULING 2026-11-29 (feature map item 3): people completing a Space's free Practices and
-- Journeys becomes an earned standing signal. Paid programs never count.
--
-- THE COLUMN. `programs`: distinct people who, in the same trailing window `gatherings_held` counts,
-- finished one of this Space's free Journeys (journey_enrollments.completed_at, no order on the
-- enrolment, no live product selling the Journey, no membership gate) or completed one of its
-- Practices (practice_logs.completed). One person counts once per Space. Counts only, a thing people
-- DID with what the Space made. No plan, tier, entitlement or payment column joins this table here or
-- ever: the rollup reads those columns only to throw a sold program out.
--
-- SCORING stays in lib/spaces/standing.ts (one definition, two callers). The signal joins the DOING
-- half with its own weight; no existing weight moved, because the halves renormalise over the
-- signals present. Before the first nightly pass after this applies, the column reads 0 for everyone.
--
-- House style: additive + idempotent (add column if not exists); no em or en dashes. The hand edit
-- in lib/database.types.ts adds the column so the typed shape does not lag (ADR-246).

alter table public.space_standing
  add column if not exists programs integer not null default 0;

comment on column public.space_standing.programs is
  'Distinct people who finished this Space''s free Journeys or completed its Practices in the trailing window. A sold or membership-gated Journey, or an enrolment with an order, never counts. The eighth standing signal (LIVE-2591).';

comment on table public.space_standing is
  'Nightly per-Space standing rollup (LIVE-263): eight earned signals (gatherings held, attendance, free programs finished, upcoming, rooms, audience, commons, care) plus the resolved 0..1 standing score the Space directory orders by. Counts only. NO plan, tier, entitlement or payment column: exposure is earned, never sold. Attendance joined 2026-09-28 (LIVE-456); free programs joined 2026-11-29 (LIVE-2591). Rebuilt by app/api/cron/refresh-traits; scored by lib/spaces/standing.ts.';

-- Rollback: alter table public.space_standing drop column if exists programs; and restore the table
-- comment of 20270345009300_space_standing_attendance.sql. The rollup must roll back in the same
-- deploy or its upsert fails with PGRST204 on the missing column.
