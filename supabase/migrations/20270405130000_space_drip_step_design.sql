-- EMAIL-202: a sequence email can be designed in the Email app's writer (screen D6 "Open in the editor"), like any
-- other Space email. block_json holds the designed blocks (null = the plain subject and body, as every existing
-- step is); preheader is the line people see after the subject. The plain body stays: a Personal sequence still
-- sends it, and it is the fallback when a design compiles to nothing. Additive and idempotent.

alter table public.space_drip_steps
  add column if not exists block_json jsonb,
  add column if not exists preheader text;

comment on column public.space_drip_steps.block_json is
  'EMAIL-202: the designed blocks from the Email app writer; null means the plain subject and body.';
comment on column public.space_drip_steps.preheader is
  'EMAIL-202: the preview line shown after the subject for a designed sequence email.';
