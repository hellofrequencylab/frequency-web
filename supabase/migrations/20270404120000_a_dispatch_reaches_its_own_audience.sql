-- A DISPATCH REACHES ITS OWN AUDIENCE (LIVE-4640).
--
-- The first policy on `dispatches` let any signed-in member read every published row, and the comments
-- policy was `using (true)`. A Circle's, a Space's or a private event's Dispatch, with its replies, could
-- be read by anyone holding a session and the public key.
--
-- THE RULE: through the API a member reads their own Dispatches and the ones sent to everyone. An event
-- update is stored as 'global' and is NOT for everyone, so it is left out. Comments follow the Dispatch
-- they are on. Every page that lists or opens a scoped Dispatch reads as the service role and asks the
-- audience in lib/events/dispatch-audience.ts, so no page changes.
--
-- Idempotent: two read policies replaced. No data changes.
-- ROLLBACK: recreate "Anyone authenticated can read published dispatches" (20240106000000) and
-- "Authenticated users can read dispatch comments" (20240108000000), then drop the two below.

begin;

drop policy if exists "Anyone authenticated can read published dispatches" on public.dispatches;
drop policy if exists "Members read their own and community Dispatches" on public.dispatches;
create policy "Members read their own and community Dispatches"
  on public.dispatches for select to authenticated
  using (
    author_id = (select p.id from public.profiles p where p.auth_user_id = (select auth.uid()))
    or (status = 'published' and hidden_at is null and audience_scope = 'global' and dispatch_type <> 'event')
  );

drop policy if exists "Authenticated users can read dispatch comments" on public.dispatch_comments;
drop policy if exists "Comments follow the Dispatch they are on" on public.dispatch_comments;
create policy "Comments follow the Dispatch they are on"
  on public.dispatch_comments for select to authenticated
  using (
    author_id = (select p.id from public.profiles p where p.auth_user_id = (select auth.uid()))
    or exists (select 1 from public.dispatches d where d.id = dispatch_id)
  );

commit;
