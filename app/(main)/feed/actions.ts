'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { holdsPlaceInCircleScope } from '@/lib/circles/removal'
import { runsCircle } from '@/lib/circles/post-audience'
import { getMyProfileId, getCallerProfile } from '@/lib/auth'
import { processGamificationEvent, recordStreakActivity } from '@/lib/achievements'
import { recordEngagementEvent } from '@/lib/engagement/events'
import { awardGems } from '@/lib/gems'
import { isReactionKey } from '@/lib/feed/reactions'
import { type ActionResult, ok, fail } from '@/lib/action-result'
import { canModeratePost } from '@/lib/moderation/scope'
import { canInteractOnWall } from '@/lib/spaces/community-wall'
import { isBlockedBetween } from '@/lib/blocking'
import { routeNotification } from '@/lib/notifications/router'
import { resolveSendGate } from '@/lib/comms/send-gate'
import { log } from '@/lib/log'
import { listShareablesFor } from '@/lib/feed/shareables'
import { asWebRole, isStaff, type CommunityRole } from '@/lib/core/roles'
import {
  DISPATCH_VISIBILITY,
  dispatchScopesFor,
  isDispatchScope,
  normalizePollOptions,
  type DispatchScope,
} from '@/lib/feed/compose-kinds'
import {
  assembleThread,
  aggregateReactionState,
  groupReactionRows,
  type RawComment,
  type CommentThread,
} from '@/lib/feed/comment-thread'

const HOST_PLUS = ['host', 'guide', 'mentor', 'janitor']

// SCAN-680: the post types and visibilities a MEMBER may send. The enum also holds `system`,
// `space_update`, `blog` and `recap`, which the platform writes itself; a crafted action call
// used to reach the insert with any of them (the admin client bypasses RLS), and `system`
// renders as an unattributed line in the platform voice with no Report menu.
const WRITTEN_POST_TYPES = ['feed', 'note', 'announcement'] as const
// LIVE-682: a Poll and an Ask are member kinds too; neither renders in the platform voice.
const MEMBER_POST_TYPES = [...WRITTEN_POST_TYPES, 'poll', 'ask'] as const
type MemberPostType = (typeof MEMBER_POST_TYPES)[number]
const MEMBER_VISIBILITIES = ['public', 'group', 'cluster'] as const
type MemberVisibility = (typeof MEMBER_VISIBILITIES)[number]

// SCAN-682 / SCAN-683: the parent of a reply, read UNDER RLS (the session client) so the posts
// SELECT policy answers every visibility arm (public, region, group, cluster, Space); a parent
// the caller may not read comes back null. Both the reply writer and the thread reader use it.
async function readVisibleParent(parentId: string) {
  const supabase = await createClient()
  const { data } = await supabase
    .from('posts')
    .select('scope_id, scope_space_id, visibility, author_id')
    .eq('id', parentId)
    .maybeSingle()
  return data
}

// May this profile WRITE a post with this visibility into this scope? The posts INSERT policy,
// mirrored, because the admin client skips it (SCAN-210 for createPost; SCAN-682 widened it to
// replies, which used to gate `group` only and so let any member write into a cluster or region
// thread): `public` always; `region` only the caller's own region; `group` active membership or
// running the Circle;
// `cluster` active membership OR hosting the circle.
async function canWriteInScope(
  admin: ReturnType<typeof createAdminClient>,
  profileId: string,
  visibility: string,
  scopeId: string | null,
): Promise<boolean> {
  if (visibility === 'public') return true
  if (!scopeId) return false
  if (visibility === 'region') {
    const { data: me } = await admin
      .from('profiles')
      .select('nexus_region_id')
      .eq('id', profileId)
      .maybeSingle()
    return !!me?.nexus_region_id && me.nexus_region_id === scopeId
  }
  // `group`: an active member, or whoever runs the Circle (its Host, a steward of the Space that
  // owns it), who needs no membership row. The policy twin is 20270402040400.
  if (visibility === 'group') return (await isActiveMember(admin, profileId, scopeId)) || runsCircle(admin, scopeId, profileId)
  if (visibility === 'cluster') {
    const [member, { data: hosted }] = await Promise.all([
      isActiveMember(admin, profileId, scopeId),
      admin.from('circles').select('id').eq('id', scopeId).eq('host_id', profileId).maybeSingle(),
    ])
    return member || !!hosted
  }
  return false
}

// Is this profile an active member of the circle? Gates writes/reads on
// group-scoped (private circle) content.
async function isActiveMember(
  admin: ReturnType<typeof createAdminClient>,
  profileId: string,
  circleId: string,
): Promise<boolean> {
  const { data } = await admin
    .from('memberships')
    .select('id')
    .eq('profile_id', profileId)
    .eq('circle_id', circleId)
    .eq('status', 'active')
    .maybeSingle()
  return !!data
}

// Notify members @mentioned in a post/reply body: store post_mentions + create
// in-app 'mention' notifications (best-effort). Shared by createPost + createReply.
async function fanOutMentions(
  admin: ReturnType<typeof createAdminClient>,
  postId: string,
  body: string,
  authorId: string,
  context: string,
  audience: { visibility: string | null; scopeId: string | null },
) {
  const handles = [
    ...new Set(Array.from(body.matchAll(/@([a-zA-Z0-9_]+)/g), (m) => m[1].toLowerCase())),
  ]
  if (handles.length === 0) return
  const { data: mentioned } = await admin.from('profiles').select('id, handle').in('handle', handles)
  const candidates = (mentioned ?? []).filter((p) => p.id !== authorId)
  if (candidates.length === 0) return
  // SCAN-683: a block in either direction ends the mention. One batched read over the pair set
  // instead of a per-handle RPC.
  const ids = candidates.map((p) => p.id)
  const { data: blocks } = await admin
    .from('blocked_users')
    .select('blocker_id, blocked_id')
    .or(`and(blocker_id.eq.${authorId},blocked_id.in.(${ids.join(',')})),and(blocked_id.eq.${authorId},blocker_id.in.(${ids.join(',')}))`)
  const blocked = new Set((blocks ?? []).flatMap((b) => [b.blocker_id, b.blocked_id]))
  let targets = candidates.filter((p) => !blocked.has(p.id))
  // A members-only post in a closed Circle is for the people inside it. Naming someone outside it
  // writes no mention and sends no notice, so the post is not announced to a person who may not
  // read it and does not appear on their profile.
  if (audience.visibility === 'group' && audience.scopeId) {
    const scopeId = audience.scopeId
    const inside = await Promise.all(targets.map((p) => holdsPlaceInCircleScope(admin, scopeId, p.id)))
    targets = targets.filter((_, i) => inside[i])
  }
  if (targets.length === 0) return
  try {
    await admin
      .from('post_mentions')
      .insert(targets.map((p) => ({ post_id: postId, profile_id: p.id })))
  } catch {
    /* non-critical */
  }
  // The bell row rides the router, so each mentioned member's own inapp_mentions switch (and
  // suppression) decides whether it is written. Best-effort per recipient.
  for (const p of targets) {
    try {
      await routeNotification('post.mention', { profileId: p.id }, { authorId, postId, context })
    } catch {
      /* non-critical */
    }
  }
}

export async function createPost(formData: FormData): Promise<ActionResult> {
  const body = (formData.get('body') as string | null)?.trim()
  const scopeId = formData.get('scopeId') as string | null
  const rawVisibility = (formData.get('visibility') as string | null) || 'public'
  const rawType = (formData.get('post_type') as string | null) || 'feed'
  const imageUrl = (formData.get('imageUrl') as string | null)?.trim() || null
  // SCAN-680: refuse anything outside the member allowlists BEFORE any database work, so a forged
  // `system` or `space_update` never reaches the insert. The composer only sends these values.
  if (
    !(MEMBER_POST_TYPES as readonly string[]).includes(rawType) ||
    !(MEMBER_VISIBILITIES as readonly string[]).includes(rawVisibility)
  ) {
    return fail('Could not save your post. Please try again.')
  }
  const postType = rawType as MemberPostType
  const requestedVisibility = rawVisibility as MemberVisibility
  const isAnnouncement = postType === 'announcement'

  // LIVE-682: a Dispatch carries a scope from the picker. A request without one is today's
  // Dispatch, the Hub reach (`cluster`): beyond the circle, to the hub or the topical channel's
  // followers if hub-less. A member's post stays circle-only (`group`).
  const rawScope = formData.get('dispatch_scope')
  const dispatchScope: DispatchScope = isDispatchScope(rawScope) ? rawScope : 'hub'
  const visibility: MemberVisibility | 'region' = isAnnouncement ? DISPATCH_VISIBILITY[dispatchScope] : requestedVisibility

  // LIVE-682: a Poll carries 2 to 6 options; the post body is its question.
  let pollOptions: string[] = []
  if (postType === 'poll') {
    const r = normalizePollOptions(formData.getAll('poll_option'))
    if (!r.ok) return fail(r.error)
    pollOptions = r.options
    if (!body) return fail('Ask the question your poll is about.')
  }
  if (postType === 'ask' && !body) return fail('Write the question you want to ask.')

  if ((!body && !imageUrl) || !scopeId) return fail('Write something to post.')

  const profileId = await getMyProfileId()
  if (!profileId) redirect('/sign-in')

  // The admin client bypasses RLS, so authorisation MUST be enforced here.
  const admin = createAdminClient()

  // Announcements pin to the top and broadcast beyond the circle, so they are restricted to the
  // scopes the author leads (dispatchScopesFor: host+ for circle and hub, Mentor for the Nexus,
  // platform staff for everyone). The UI offers only those; this stops a crafted request.
  let postScopeId: string = scopeId
  if (isAnnouncement) {
    const { data: profile } = await admin
      .from('profiles')
      .select('community_role, web_role, nexus_region_id')
      .eq('id', profileId)
      .maybeSingle()
    const row = profile as { community_role: string | null; web_role: string | null; nexus_region_id: string | null } | null
    if (!row || (!HOST_PLUS.includes(row.community_role ?? '') && !isStaff(asWebRole(row.web_role)))) {
      return fail('Only hosts can post an announcement.')
    }
    const allowed = dispatchScopesFor({
      communityRole: row.community_role as CommunityRole | null,
      isStaff: isStaff(asWebRole(row.web_role)),
      hasRegion: !!row.nexus_region_id,
    })
    if (!allowed.includes(dispatchScope)) return fail('You can’t send a Dispatch that far.')
    // The two wide scopes are not about this circle: the Nexus reach is the author's region, and
    // Everyone is posted from the author's own wall.
    if (dispatchScope === 'nexus' && row.nexus_region_id) postScopeId = row.nexus_region_id
    if (dispatchScope === 'everyone') postScopeId = profileId
  }

  // Circle-scoped posts require a real relationship to that circle.
  //
  // 🔴 `cluster` IS IN THIS GATE, AND USED NOT TO BE (SCAN-210). The host+ check above proves the
  // author may post an ANNOUNCEMENT; it says nothing about WHICH circle. Announcements are coerced
  // to `cluster` at the top of this function, so they fell straight past a check that named only
  // `group` — and because the admin client bypasses RLS, the database's own rule never ran. That
  // rule is not silent on the question:
  //
  //     posts: insert (crew+ in scope) … (visibility = 'cluster' AND (scope_id = ANY
  //       (private.get_my_circle_ids()) OR EXISTS (select 1 from circles c
  //       where c.id = posts.scope_id and c.host_id = private.get_my_profile_id())))
  //
  // So the database would have refused exactly what this action accepted: any host+ account could
  // pin an announcement into ANY circle by passing its id. The check below is that predicate,
  // mirrored — active membership, OR hosting the circle. Widening it is a schema decision, not an
  // action one; change the policy first.
  if (visibility === 'group' || visibility === 'cluster') {
    const [{ data: membership }, { data: hosted }] = await Promise.all([
      admin
        .from('memberships')
        .select('id')
        .eq('profile_id', profileId)
        .eq('circle_id', scopeId)
        .eq('status', 'active')
        .maybeSingle(),
      // `cluster` admits the Host, matching the policy. `group` admits whoever RUNS the Circle
      // (its Host, a steward of the Space that owns it) with no membership row, matching the
      // policy of 20270402040400. Nobody else gets in by either arm.
      visibility === 'cluster'
        ? admin.from('circles').select('id').eq('id', scopeId).eq('host_id', profileId).maybeSingle()
        : runsCircle(admin, scopeId, profileId).then((runs) => ({ data: runs ? { id: scopeId } : null })),
    ])
    if (!membership && !hosted) {
      return fail(
        visibility === 'cluster'
          ? 'You can only announce in a circle you belong to or host.'
          : 'Join this circle to post here.',
      )
    }
  }

  // SCAN-683: a public post whose scope is ANOTHER member's profile is a note on their wall.
  // A block in either direction closes the wall, matching what the help center promises.
  const wallId: string = postScopeId
  // A post marked public still lands inside the Circle it is aimed at, so a CLOSED Circle needs a
  // place in it: its Host or an active member. Someone removed from it, or never in it, is refused
  // here because the insert below bypasses the policy that now says the same (20270402040000).
  if (visibility === 'public' && wallId !== profileId && !(await holdsPlaceInCircleScope(admin, wallId, profileId))) {
    return fail('Join this circle to post here.')
  }
  if (visibility === 'public' && wallId !== profileId) {
    const { data: wallOwner } = await admin.from('profiles').select('id').eq('id', wallId).maybeSingle()
    if (wallOwner && (await isBlockedBetween(profileId, wallId))) {
      return fail('You can’t post here.')
    }
  }

  const mediaUrls = imageUrl ? [imageUrl] : []

  const { data: post, error } = await admin.from('posts').insert({
    author_id: profileId,
    body: body || '',
    scope_id: postScopeId,
    visibility,
    post_type: postType,
    is_pinned: isAnnouncement,
    media_urls: mediaUrls,
  }).select('id').single()

  if (error) {
    console.error('[createPost]', error.message)
    return fail('Could not save your post. Please try again.')
  }

  // A poll is its options: if they do not land, the post goes too rather than show a question
  // nobody can answer.
  if (post && pollOptions.length > 0) {
    const { error: optError } = await admin
      .from('post_poll_options')
      .insert(pollOptions.map((label, position) => ({ post_id: post.id, label, position })))
    if (optError) {
      console.error('[createPost] poll options', optError.message)
      await admin.from('posts').delete().eq('id', post.id)
      return fail('Could not save your poll. Please try again.')
    }
  }

  // Fire gamification events (non-blocking)
  processGamificationEvent({ type: 'post_create', profileId }).catch((e) => console.error('[feed gamification]', e))
  recordStreakActivity(profileId, 'posting').catch((e) => console.error('[feed gamification]', e))
  awardGems(profileId, 'post_create').catch((e) => console.error('[feed gamification]', e))
  // 2026-09-05 (scan2 L4-01): the ledger row the admin Automations `post_create` trigger matches
  // on. The three calls above never reach engagement_events, so a rule on this trigger never
  // fired. Keyed on the post id (exactly-once), best-effort like the rewards beside it.
  if (post) {
    recordEngagementEvent({
      idempotencyKey: `post_create:${post.id}`,
      source: 'web',
      eventType: 'post_create',
      actorProfileId: profileId,
      context: { postId: post.id, scopeId, visibility, postType },
    }).catch((e) => console.error('[feed engagement]', e))
  }

  // Notify mentioned members (best-effort, non-blocking).
  if (post) await fanOutMentions(admin, post.id, body || '', profileId, 'a post', { visibility, scopeId: postScopeId })

  revalidatePath('/feed')
  revalidatePath('/circles', 'layout')
  revalidatePath('/people', 'layout')
  return ok()
}

// The ids of the circles this profile hosts (`circles.host_id = profileId`): the set the
// `posts` policies scope a host's moderation to. One indexed read; fail-safe to an empty list so
// a failed read denies rather than admits.
async function hostedCircleIds(
  admin: ReturnType<typeof createAdminClient>,
  profileId: string,
): Promise<string[]> {
  const { data } = await admin.from('circles').select('id').eq('host_id', profileId)
  return (data ?? []).map((c) => c.id)
}

// May the caller delete, pin, or unpin this post? The one moderation gate for the three actions
// below (L7-1): read the post's author + scope, read the caller's hosted circles, and ask the pure
// `canModeratePost` (lib/moderation/scope.ts), which mirrors the policies the admin client skips:
// the author, platform staff (web_role), or a host INSIDE a circle they host. Returns null when
// the post does not exist, which the callers treat the same as a denial.
async function canCallerModeratePost(
  admin: ReturnType<typeof createAdminClient>,
  caller: NonNullable<Awaited<ReturnType<typeof getCallerProfile>>>,
  postId: string,
): Promise<boolean> {
  const { data: post } = await admin
    .from('posts')
    .select('author_id, scope_id')
    .eq('id', postId)
    .maybeSingle()
  if (!post) return false
  // The author needs no circle lookup; only a would-be moderator pays for the second read.
  const hosted = post.author_id === caller.id ? [] : await hostedCircleIds(admin, caller.id)
  return canModeratePost({
    callerId: caller.id,
    communityRole: caller.community_role,
    webRole: caller.webRole,
    post,
    hostedCircleIds: hosted,
  })
}

export async function deletePost(postId: string) {
  const caller = await getCallerProfile()
  if (!caller) redirect('/sign-in')

  // Admin client to bypass RLS. The author may delete their own post; host+
  // (and admin tiers) may delete any post for moderation. The menu offers the
  // same set, so the server must honor it — otherwise a host deleting someone
  // else's post silently no-ops.
  //
  // 🔴 "ANY post" above was the defect (L7-1). `host` is self-granted (publishing a Circle runs
  // `ensureHostOnOwnership`), so `HOST_PLUS.includes(community_role)` let any member who had ever
  // published a circle delete any post on the platform. The policy this client bypasses says
  // `author_id = me OR (host+ AND scope_id IN (circles I host))`; `canCallerModeratePost` is that
  // predicate, with platform staff (web_role) as the only platform-wide arm. The menu still offers
  // Delete to every host+, so a host outside their circle now gets the same silent no-op an author
  // gets on someone else's post, which is the shape this action always had for a denial.
  const admin = createAdminClient()
  if (!(await canCallerModeratePost(admin, caller, postId))) return

  const { error } = await admin.from('posts').delete().eq('id', postId)

  if (error) {
    console.error('[deletePost]', error.message)
    return
  }

  revalidatePath('/feed')
  revalidatePath('/circles', 'layout')
  revalidatePath('/people', 'layout')
}

export async function createReply(parentId: string, body: string): Promise<ActionResult> {
  const trimmed = body.trim().slice(0, 5000)
  if (!trimmed) return fail('Write something to reply.')

  const profileId = await getMyProfileId()
  if (!profileId) redirect('/sign-in')

  // SCAN-682: the parent is read UNDER RLS, so a cluster or region post the caller may not see is
  // "no longer available" to them, exactly as the SELECT policy would answer. The admin client is
  // kept for the insert and the fan-out below, which is why the write gate is mirrored here too.
  const parent = await readVisibleParent(parentId)
  if (!parent) return fail('That post is no longer available.')

  // Self-reply guard: replying to your OWN post grants nothing (anti-farming).
  // A user can't pump Gems or a comment badge by talking to himself.
  const isSelfReply = parent.author_id === profileId

  // SCAN-683: a block in either direction between the replier and the post's author closes the
  // thread to them, with the same answer an unreadable post gives.
  if (!isSelfReply && parent.author_id && (await isBlockedBetween(profileId, parent.author_id))) {
    return fail('That post is no longer available.')
  }

  // Replying inherits the parent's scope and visibility, so the reply must pass the same INSERT
  // predicate a top-level post in that scope passes (group membership, cluster membership or
  // hosting, the caller's own region). Any user could otherwise write into a thread by replying.
  const admin = createAdminClient()
  if (parent.scope_space_id) {
    // A Space's Community wall (ADR-1938): the circle membership rule below does not apply, the wall's
    // own does. The owner, the team and members reply; a follower only when the owner allows it.
    if (!(await canInteractOnWall({ wallSpaceId: parent.scope_space_id, profileId }))) {
      return fail('Replying here is for the people this Space has let in.')
    }
  } else if (!(await canWriteInScope(admin, profileId, parent.visibility ?? '', parent.scope_id))) {
    return fail(parent.visibility === 'group' ? 'Join this circle to reply here.' : 'You can’t reply here.')
  }

  const { data: reply, error } = await admin.from('posts').insert({
    author_id:  profileId,
    body:       trimmed,
    scope_id:   parent.scope_id,
    scope_space_id: parent.scope_space_id,
    visibility: parent.visibility,
    post_type:  'feed',
    parent_id:  parentId,
  }).select('id').maybeSingle()

  if (error) {
    console.error('[createReply]', error.message)
    return fail('Could not post your reply. Please try again.')
  }

  // Notify members @mentioned in the reply (same fan-out as top-level posts).
  if (reply) await fanOutMentions(admin, reply.id, trimmed, profileId, 'a reply', { visibility: parent.visibility, scopeId: parent.scope_id })

  // SCAN-685: the Replies switch promised reply alerts and nothing sent one. Tell the parent's
  // author, in-app, through the comments gate (the same gate the guestbook notice reads); skip a
  // self-reply and an author the reply already @mentions (they get the mention). Best-effort.
  // An author the Circle has since removed may no longer read a members-only thread, so they are
  // not told about it either.
  const authorMayRead = parent.visibility !== 'group' || !parent.scope_id || !parent.author_id
    || (await holdsPlaceInCircleScope(admin, parent.scope_id, parent.author_id))
  if (reply && !isSelfReply && parent.author_id && authorMayRead) {
    await notifyParentAuthor(admin, parent.author_id, profileId, parentId, trimmed)
  }

  // Only reward replies to OTHER people's posts — never your own.
  if (!isSelfReply) {
    awardGems(profileId, 'comment_reply').catch((e) => console.error('[feed gamification]', e))
    processGamificationEvent({ type: 'post_create', profileId }).catch((e) => console.error('[feed gamification]', e))
  }

  // No revalidation: PostReplies re-fetches the thread (and re-derives the count)
  // optimistically right after this resolves, so revalidating the feed here would
  // only refetch the whole feed RPC for nothing (the same wasted work as the old
  // reaction lag).
  return ok()
}

async function notifyParentAuthor(
  admin: ReturnType<typeof createAdminClient>,
  authorId: string,
  replierId: string,
  postId: string,
  replyBody: string,
) {
  try {
    const { data: author } = await admin.from('profiles').select('handle').eq('id', authorId).maybeSingle()
    const handle = author?.handle?.toLowerCase()
    // A reply that @mentions the author already reaches them as a mention, so the reply notice
    // steps aside. Only when that mention can actually land, though: with Mentions off and
    // Replies on, the reply notice is the one they asked for (LIVE-2361).
    if (handle && new RegExp(`@${handle}(?![a-zA-Z0-9_])`, 'i').test(replyBody)
      && (await resolveSendGate(authorId, 'inapp', 'mentions')).allowed) return
    await routeNotification('post.reply', { profileId: authorId }, { replierId, postId })
  } catch (err) {
    log.warn('[feed] reply notice failed', { authorId, postId, error: err instanceof Error ? err.message : String(err) })
  }
}

// The columns every comment row needs (author drives avatar + ProfileFlair).
const COMMENT_SELECT = `id, body, created_at, parent_id,
       author:profiles!author_id ( id, display_name, handle, avatar_url, membership_tier )`

// Cap the subtree so a runaway thread can't fan out unbounded. Top-level comments
// are bounded here; nested replies are fetched in ONE follow-up over those ids.
const TOP_LEVEL_LIMIT = 100
const NESTED_LIMIT = 300

/**
 * Fetch the full 2-level comment subtree for a root post.
 *
 * Two batched queries (no N+1):
 *   1. direct children   — `parent_id = parentId`
 *   2. nested replies    — `parent_id IN (childIds)` (one round-trip)
 * then ONE `post_reactions` read over every comment id for the emoji reaction
 * rows (grouped per comment for the bar) + whether the viewer reacted. The same
 * private-circle gate and `hidden_at IS NULL` filter apply to BOTH comment queries.
 *
 * Returns top-level comments (each with a `replies` array) plus the subtree
 * `total` — the count the comment badge should show.
 */
// Timed (action.feed.fetch_replies): comment-thread expansion is a frequent read
// (two batched post queries + one reaction read). Wrap the body in log.time so its
// duration_ms + ok are queryable by the same event vocabulary as the rest of the
// observability surface; log.time re-throws so behavior is unchanged.
export async function fetchReplies(parentId: string): Promise<CommentThread> {
  return log.time('action.feed.fetch_replies', () => fetchRepliesUncounted(parentId))
}

async function fetchRepliesUncounted(parentId: string): Promise<CommentThread> {
  const empty: CommentThread = { comments: [], total: 0 }

  const profileId = await getMyProfileId()
  if (!profileId) return empty

  // SCAN-682: the parent is read UNDER RLS. A thread the caller may not see (a private circle,
  // another region, a cluster they are outside of) is empty to them, whatever its visibility.
  const parent = await readVisibleParent(parentId)
  if (!parent) return empty
  const admin = createAdminClient()

  // 1. Direct children of the root post.
  const { data: topRows } = await admin
    .from('posts')
    .select(COMMENT_SELECT)
    .eq('parent_id', parentId)
    .is('hidden_at', null)
    .order('created_at', { ascending: true })
    .limit(TOP_LEVEL_LIMIT)

  const topLevel = (topRows ?? []) as unknown as RawComment[]
  const topIds = topLevel.map((c) => c.id)

  // 2. One batched follow-up for the nested replies (children of the children).
  let nested: RawComment[] = []
  if (topIds.length > 0) {
    const { data: nestedRows } = await admin
      .from('posts')
      .select(COMMENT_SELECT)
      .in('parent_id', topIds)
      .is('hidden_at', null)
      .order('created_at', { ascending: true })
      .limit(NESTED_LIMIT)
    nested = (nestedRows ?? []) as unknown as RawComment[]
  }

  // 3. One reaction read over every comment id (top-level + nested) — ALL emoji,
  //    so each comment's emoji `ReactionBar` can group per-emoji counts AND seed
  //    the viewer's own. `aggregateReactionState` gives the rolled-up totals;
  //    `groupReactionRows` keeps the raw rows per comment for the bar. One batched
  //    read mirrors how the feed loader derives a post's reaction state.
  const allIds = [...topIds, ...nested.map((r) => r.id)]
  let reactions = new Map<string, { reaction_count: number; viewer_reacted: boolean }>()
  let reactionRowsById = new Map<string, Array<{ reaction_type: string; profile_id: string }>>()
  if (allIds.length > 0) {
    const { data: reactionRows } = await admin
      .from('post_reactions')
      .select('post_id, profile_id, reaction_type')
      .in('post_id', allIds)
    const rows = (reactionRows ?? []) as Array<{
      post_id: string
      profile_id: string
      reaction_type: string
    }>
    reactions = aggregateReactionState(rows, profileId)
    reactionRowsById = groupReactionRows(rows)
  }

  return assembleThread(topLevel, nested, reactions, reactionRowsById)
}

// Toggle the caller's reaction (one of the curated emoji set, lib/feed/reactions.ts)
// on a post. This is the site's highest-frequency interaction, so it is deliberately
// lean: the client (ReactionBar) owns the optimistic UI and tells us the DIRECTION
// it just applied (`activate`), so we do exactly ONE idempotent write and NO
// revalidation (the client already reflects the change; revalidating would refetch
// the whole feed and reintroduce the old lag).
// Returns the new {active, count} so the client can reconcile its base state.
export async function toggleReaction(
  postId: string,
  reactionType: string,
  activate: boolean,
): Promise<ActionResult<{ active: boolean; count: number }>> {
  // Validate against the shared allowed set — never write an emoji the picker
  // can't offer. The same guard the client keys off, enforced server-side.
  if (!isReactionKey(reactionType)) return fail('Unknown reaction')

  const profileId = await getMyProfileId()
  if (!profileId) return fail('Not signed in')

  // The user client so RLS applies (a member may only react as themselves).
  const supabase = await createClient()

  if (activate) {
    // A reaction on a Space wall post follows the wall's rule, not the open crew+ policy (ADR-1938).
    const { data: target } = await createAdminClient()
      .from('posts')
      .select('scope_space_id, scope_id, visibility')
      .eq('id', postId)
      .maybeSingle()
    if (!(await canInteractOnWall({ wallSpaceId: target?.scope_space_id, profileId }))) {
      return fail('Reacting here is for the people this Space has let in.')
    }
    // A members-only post in a closed Circle takes reactions from the people inside it, including
    // after a removal from a tab that was already open (private.can_react_on_post says the same).
    if (target?.visibility === 'group' && target.scope_id && !(await holdsPlaceInCircleScope(createAdminClient(), target.scope_id, profileId))) {
      return fail('Reacting here is for the members of this circle.')
    }
    // Idempotent insert against the unique (post_id, profile_id, reaction_type)
    // constraint: a double-tap that races just no-ops instead of erroring.
    // `.select()` returns the row only when this upsert actually INSERTED — a
    // duplicate (ignored) yields no rows. We use that to award only on a
    // genuinely-new reaction (anti-farming: un-react/re-react can't pump the cap).
    const { data: inserted, error } = await supabase
      .from('post_reactions')
      .upsert(
        { post_id: postId, profile_id: profileId, reaction_type: reactionType },
        { onConflict: 'post_id,profile_id,reaction_type', ignoreDuplicates: true },
      )
      .select('id')
    if (error) {
      console.error('[toggleReaction]', error.message)
      return fail('Could not save your reaction')
    }
    // Anti-farming: a member must not earn one gem PER emoji on a single post (the
    // emoji set would otherwise 6× the old cap). Award only the FIRST reaction —
    // of any type — this member lands on someone ELSE's post. `inserted.length > 0`
    // means this upsert genuinely INSERTED (a re-react can't re-trigger it); we
    // then confirm no OTHER reaction row by this member already existed on the post.
    const isNewReaction = (inserted?.length ?? 0) > 0
    if (isNewReaction) {
      const admin = createAdminClient()
      const { data: post } = await admin
        .from('posts')
        .select('author_id')
        .eq('id', postId)
        .maybeSingle()
      if (post && post.author_id !== profileId) {
        // Count this member's reactions on the post AFTER the insert. Exactly 1 =>
        // this is their first reaction here, so it earns the gem; >1 => they had
        // already reacted (a different emoji) and earned it then, so no double-pay.
        const { count: myReactionCount } = await admin
          .from('post_reactions')
          .select('id', { count: 'exact', head: true })
          .eq('post_id', postId)
          .eq('profile_id', profileId)
        if ((myReactionCount ?? 0) <= 1) {
          awardGems(profileId, 'reaction').catch((e) => console.error('[feed gamification]', e))
        }
      }
    }
  } else {
    // Idempotent un-react: delete by the natural key, no pre-existence check.
    const { error } = await supabase
      .from('post_reactions')
      .delete()
      .match({ post_id: postId, profile_id: profileId, reaction_type: reactionType })
    if (error) {
      console.error('[toggleReaction]', error.message)
      return fail('Could not remove your reaction')
    }
  }

  // Re-read this reaction's count so the client's base state stays exact even if a
  // concurrent reaction landed; cheap (a single indexed count on one post).
  const { count } = await supabase
    .from('post_reactions')
    .select('id', { count: 'exact', head: true })
    .eq('post_id', postId)
    .eq('reaction_type', reactionType)

  return ok({ active: activate, count: count ?? 0 })
}

// Pin / unpin share deletePost's gate (L7-2): the UPDATE policy `posts: author update or host pins
// in circle` has the same predicate as the DELETE one, so the same helper answers both. A silent
// return on denial is the shape these two always had.
export async function pinPost(postId: string) {
  const caller = await getCallerProfile()
  if (!caller) return
  const admin = createAdminClient()
  if (!(await canCallerModeratePost(admin, caller, postId))) return
  await admin.from('posts').update({ is_pinned: true }).eq('id', postId)
  revalidatePath('/feed')
}

export async function unpinPost(postId: string) {
  const caller = await getCallerProfile()
  if (!caller) return
  const admin = createAdminClient()
  if (!(await canCallerModeratePost(admin, caller, postId))) return
  await admin.from('posts').update({ is_pinned: false }).eq('id', postId)
  revalidatePath('/feed')
}

/** Set your own avatar (the Zap menu's "Take a profile pic", ADR-230). The file
 *  is already in the avatars bucket (client upload, own folder); this persists
 *  the public URL onto the caller's own profile and nothing else. */
export async function updateMyAvatar(avatarUrl: string): Promise<void> {
  const profileId = await getMyProfileId()
  if (!profileId) throw new Error('Not signed in')
  if (!/^https:\/\//.test(avatarUrl) || avatarUrl.length > 600) throw new Error('Bad avatar URL')
  const admin = createAdminClient()
  const { error } = await admin.from('profiles').update({ avatar_url: avatarUrl }).eq('id', profileId)
  if (error) throw new Error(error.message)
  revalidatePath('/feed')
  revalidatePath('/people', 'layout')
}

// LIVE-682: vote in a feed poll, change the vote, or (same option again) take it back. The post is
// read UNDER RLS first, so a member can only vote in a poll they can see; the vote itself is
// written by the service role (post_poll_votes has no client write policy) and the trigger keeps
// each option's tally.
export async function votePoll(postId: string, optionId: string): Promise<ActionResult<{ myOptionId: string | null }>> {
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Sign in to vote.')
  if (typeof postId !== 'string' || typeof optionId !== 'string') return fail('That vote could not be read.')

  const supabase = await createClient()
  const { data: visible } = await supabase.from('posts').select('id, post_type').eq('id', postId).maybeSingle()
  if (!visible || visible.post_type !== 'poll') return fail('That poll is not available.')

  const admin = createAdminClient()
  const { data: option } = await admin
    .from('post_poll_options')
    .select('id')
    .eq('id', optionId)
    .eq('post_id', postId)
    .maybeSingle()
  if (!option) return fail('That option is not on this poll.')

  const { data: existing } = await admin
    .from('post_poll_votes')
    .select('option_id')
    .eq('post_id', postId)
    .eq('profile_id', profileId)
    .maybeSingle()

  // Delete-then-insert rather than update, so the tally trigger moves one option down and the
  // other up through the same two arms it always uses.
  if (existing) {
    const { error } = await admin.from('post_poll_votes').delete().eq('post_id', postId).eq('profile_id', profileId)
    if (error) return fail('Could not change your vote. Please try again.')
    if (existing.option_id === optionId) {
      revalidatePath('/feed')
      return ok({ myOptionId: null })
    }
  }
  const { error } = await admin.from('post_poll_votes').insert({ post_id: postId, option_id: optionId, profile_id: profileId })
  if (error) return fail('Could not save your vote. Please try again.')
  revalidatePath('/feed')
  return ok({ myOptionId: optionId })
}

// LIVE-682: what a member can share into a post, the Practices they keep, the Journeys they
// follow and the upcoming events they are going to (LIVE-4893), as links the composer drops into the body. Read for the caller only. FAIL-SAFE: [].
export async function listShareables(): Promise<{ label: string; href: string; kind: 'practice' | 'journey' | 'event' }[]> {
  const profileId = await getMyProfileId()
  if (!profileId) return []
  try {
    // journey_enrollments is deny-all under RLS; the service reader is pinned to the caller's id.
    return await listShareablesFor(profileId, createAdminClient())
  } catch {
    return []
  }
}
