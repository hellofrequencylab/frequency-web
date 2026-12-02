-- A MESSAGE READY ON EVERY DEAL (owner ask 2026-12-02: "Make sure Vera has analyzed each deal and has a
-- message ready to send"; LIVE-2778). Vera's first note for a deal is kept on the deal, so a project's
-- message box opens with it already written instead of waiting on Vera.
--
--   vera_draft     {"subject": text, "body": text}, written by Vera (the morning run over open deals
--                  without one, or the drawer when it opens on a deal without one). Words only: a person
--                  reads, edits and presses Send, and the send clears it.
--   vera_draft_at  when Vera wrote it.
--
-- Additive and idempotent. RLS is unchanged: two nullable columns on an existing table, read and written
-- only by server code with the admin client after the Space's manage + crm gate.
-- Rollback: drop the two columns.

alter table public.crm_deals
  add column if not exists vera_draft jsonb,
  add column if not exists vera_draft_at timestamptz;

comment on column public.crm_deals.vera_draft is
  'Vera''s unsent first note for this deal, {"subject","body"}. A person edits and sends it; the send clears it (LIVE-2778).';
