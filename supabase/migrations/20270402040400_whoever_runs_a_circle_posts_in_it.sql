-- Whoever runs a Circle posts members-only in it. PROPOSAL: tested on a disposable local Postgres only.
--
-- WHY. 20270402040200 lets the Host, and a steward of the Space that owns the Circle, READ its
-- members-only posts with no membership row. The INSERT policy still asked for the row:
--   "posts: insert (crew+ in scope)" ... visibility = 'group' AND scope_id = ANY (get_my_circle_ids())
-- so the person answerable for a Circle could read the conversation and not write one line of it.
--
-- WHAT THIS ADDS. One arm inside the existing INSERT policy (posts keeps one permissive policy per
-- action, by contract), copied from 20270346030000 with every other condition kept word for word: a member or above, writing as themselves, a 'feed' or
-- 'note' post, top level, no Space wall scope. The only new way in is private.runs_circle: the
-- Circle's Host, or the owner or an active editor, moderator or admin seat of the active, non-root
-- Space that owns it. The restrictive "posts: circle access to post" (20270402040000) already
-- agrees, because private.holds_place_in_scope has counted runs_circle since 20270402040200.
--
-- REPLIES are not in this policy, for the same reason they are not in the existing one: no browser
-- role inserts a reply. Replies are written by the app on the service role after its own checks
-- (a block in either direction, the parent read under RLS). The app's rule for who may reply gets
-- the same arm in app/(main)/feed/actions.ts.
--
-- NOT changed: who may announce ('cluster'), post publicly, or post on a Space wall. A non-member,
-- a removed member, a member of another Circle or Space, a viewer or ended seat, platform staff
-- and a signed-out visitor are refused exactly as before.
--
-- Additive and idempotent. NEEDS 20270402040200 (private.runs_circle).
--
-- ROLLBACK: re-run "posts: insert (crew+ in scope)" from 20270346030000.

begin;

alter policy "posts: insert (crew+ in scope)" on public.posts
  with check (
    (
      scope_space_id is null
      and (private.get_my_role() >= 'member'::community_role) and (author_id = private.get_my_profile_id()) and (post_type = any (array['feed'::post_type, 'note'::post_type])) and (parent_id is null) and ((visibility = 'public'::post_visibility) or ((visibility = 'region'::post_visibility) and (scope_id = private.get_my_region_id())) or ((visibility = 'group'::post_visibility) and ((scope_id = any (private.get_my_circle_ids())) or private.runs_circle(scope_id))) or ((visibility = 'cluster'::post_visibility) and ((scope_id = any (private.get_my_circle_ids())) or (exists (select 1 from circles c where ((c.id = posts.scope_id) and (c.host_id = private.get_my_profile_id())))))))
    )
    or (
      scope_space_id is not null
      and (private.get_my_role() >= 'member'::community_role)
      and author_id = private.get_my_profile_id()
      and parent_id is null
      and visibility = 'cluster'::post_visibility
      and private.can_post_space_wall(scope_space_id)
      and (
        post_type = any (array['feed'::post_type, 'note'::post_type, 'poll'::post_type, 'ask'::post_type])
        or (post_type = 'announcement'::post_type and private.is_space_member(scope_space_id))
      )
    )
  );

commit;
