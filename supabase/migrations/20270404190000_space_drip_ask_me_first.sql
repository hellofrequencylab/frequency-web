-- EMAIL-132: Ask me first. A Space sequence can hold each email for the owner's OK before it goes out
-- (lib/spaces/drip-approval.ts). 'auto' is the default, so every existing sequence keeps sending on schedule.
-- autopilot_kind names the starter email an Autopilot sequence stands for (one per kind per Space); null on
-- every sequence an owner made. Additive and idempotent.

alter table public.space_drip_sequences
  add column if not exists approval_mode text not null default 'auto',
  add column if not exists autopilot_kind text;

do $$
begin
  alter table public.space_drip_sequences
    add constraint space_drip_sequences_approval_mode_check check (approval_mode in ('auto', 'ask'));
exception when duplicate_object then null;
end $$;

create unique index if not exists space_drip_sequences_autopilot_kind_key
  on public.space_drip_sequences (space_id, autopilot_kind)
  where autopilot_kind is not null;

comment on column public.space_drip_sequences.approval_mode is
  'EMAIL-132: auto sends on schedule; ask holds each email (enrollment context.approval_hold) for the owner''s OK.';
comment on column public.space_drip_sequences.autopilot_kind is
  'EMAIL-132: the Autopilot starter email this sequence stands for; null for sequences an owner made.';
