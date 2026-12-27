-- EMAIL-167: one condition step in a Space sequence (smart email plan 4.5, screens D6 / P7: "If they RSVP to
-- anything. Yes: skip to Email N. No: keep going"). A step is an email (every existing row, the default) or a
-- condition that sends nothing: the runner checks whether the person RSVPed to an event the Space hosts since
-- they joined the sequence, then moves them to skip_to (yes) or the next step (no). Additive and idempotent.

alter table public.space_drip_steps
  add column if not exists kind text not null default 'email',
  add column if not exists skip_to integer;

do $$
begin
  alter table public.space_drip_steps
    add constraint space_drip_steps_kind_check check (kind in ('email', 'condition'));
exception when duplicate_object then null;
end $$;

do $$
begin
  alter table public.space_drip_steps
    add constraint space_drip_steps_skip_to_check check (skip_to is null or skip_to >= 1);
exception when duplicate_object then null;
end $$;

comment on column public.space_drip_steps.kind is
  'EMAIL-167: email sends this step; condition sends nothing and branches on whether the person RSVPed to a Space event since enrolling.';
comment on column public.space_drip_steps.skip_to is
  'EMAIL-167: for a condition step, the step_order a yes jumps to (the first enabled step at or after it); null on email steps.';
