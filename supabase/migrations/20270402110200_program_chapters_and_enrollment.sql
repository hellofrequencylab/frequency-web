-- PROPOSAL ONLY (Path B, Programs). Not applied anywhere. Additive and safe to run twice.
--
-- A Space that runs a Program had no way to manage its Chapters: every Circle that carried the
-- Program's Channel was listed, in member-count order, and anyone could start a new one for as
-- long as the Program was not paused. These two tables hold what the Space's Program managers
-- decide, and nothing else:
--
--   program_chapter_listings  one row per (Program, Chapter): its place in the Program's list,
--                             whether it is listed, and a short line the Program says about it.
--                             A Chapter is still a Circle; nothing on the Circle is changed.
--   program_enrollment        one row per Program: whether it is taking new Chapters, and the
--                             line shown when it is not.
--
-- NO ROW IS A VALID STATE. A Chapter with no listing row is listed while enrollment is open and
-- waits for a decision while it is closed. A Program with no enrollment row is open. So today's
-- behaviour is unchanged until a manager makes a choice, and the app reads both tables
-- fail-soft (lib/programs/chapter-listings.ts): before this file is applied the Channel page
-- lists Chapters exactly as it does now and the management screens say the settings are not
-- available yet.
--
-- Service role only: no policies, and anon / authenticated hold no grant. The Space console
-- reads and writes through the service-role client after its own manager gate, re-read on
-- every write (app/(main)/spaces/[slug]/settings/program/chapter-actions.ts).
-- Rollback: drop table public.program_chapter_listings; drop table public.program_enrollment;

create table if not exists public.program_chapter_listings (
  channel_id uuid not null references public.topical_channels(id) on delete cascade,
  circle_id  uuid not null references public.circles(id) on delete cascade,
  position   integer not null default 0 check (position >= 0),
  published  boolean not null default true,
  note       text check (note is null or char_length(note) <= 160),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (channel_id, circle_id)
);

comment on table public.program_chapter_listings is
  'How one Program lists one of its Chapters (a Circle carrying the Program''s Channel): position in the list, listed or hidden, and a short note. No row = listed while the Program''s enrollment is open, waiting while it is closed. Service role only.';

alter table public.program_chapter_listings enable row level security;
revoke all on table public.program_chapter_listings from public;
revoke all on table public.program_chapter_listings from anon, authenticated;
grant all on table public.program_chapter_listings to service_role;

create index if not exists program_chapter_listings_circle_idx
  on public.program_chapter_listings (circle_id);
create index if not exists program_chapter_listings_updated_by_idx
  on public.program_chapter_listings (updated_by)
  where updated_by is not null;

create table if not exists public.program_enrollment (
  channel_id uuid primary key references public.topical_channels(id) on delete cascade,
  is_open    boolean not null default true,
  note       text check (note is null or char_length(note) <= 200),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

comment on table public.program_enrollment is
  'Whether a Program is taking new Chapters, and the line members see when it is not. No row = open. Closing never removes a Chapter that is already listed. Service role only.';

alter table public.program_enrollment enable row level security;
revoke all on table public.program_enrollment from public;
revoke all on table public.program_enrollment from anon, authenticated;
grant all on table public.program_enrollment to service_role;

create index if not exists program_enrollment_updated_by_idx
  on public.program_enrollment (updated_by)
  where updated_by is not null;
