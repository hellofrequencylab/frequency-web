-- SERVICE GROUPS ON THE BOOK PAGE (LIVE-3912, owner 2026-12-15).
--
-- One column: public.space_service_types.category, a short plain-text group a service sits under on a
-- Space's Book page ("Color Design", "Scalp Spa", "Holistic Healing"). Null means no group. With two or
-- more groups set, the Book page draws each group under its own heading, in the order the owner listed
-- the services, with a row of links to jump between them; otherwise it draws the one flat list it did.
--
-- Rides the table's existing access: writes stay service-role only through setSpaceServiceTypes (gated
-- on canEditProfile); the public Book page reads through the same service-role reader.
--
-- Additive and idempotent. APPLY AFTER MERGE, never before (docs/DATABASE.md). The app reads and writes
-- the column first and falls back to the older column sets when it is absent, so it runs correctly with
-- this migration UNAPPLIED.

alter table public.space_service_types
  add column if not exists category text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'space_service_types_category_len' and conrelid = 'public.space_service_types'::regclass
  ) then
    alter table public.space_service_types
      add constraint space_service_types_category_len check (category is null or char_length(category) between 1 and 60);
  end if;
end $$;

comment on column public.space_service_types.category is
  'LIVE-3912: the group this service sits under on the Book page. Null = no group.';
