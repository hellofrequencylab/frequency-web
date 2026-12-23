// Who may read a members-only post, for the reads that skip the database's own rule.
//
// A post with visibility 'group' is a Circle's members-only post. In a CLOSED Circle (any access but
// 'open') it is for the people who run the Circle (its Host, and a steward of the Space that owns it)
// and its active members, and nobody else: not another signed-in member, not a member of a different
// Circle or Space, not a person the Circle removed. The database says so in
// private.holds_place_in_scope, private.runs_circle and the policies of 20270402040100 and 040200. This is the app-side
// twin for two kinds of read that never meet those policies:
//   · service-role reads (a member's profile page, counts), where RLS does not run;
//   · the feed readers, until that migration is applied (feed_for_viewer lifts its reach gate while
//     the open feed switch is on).
//
// Every helper takes the caller's client, so no new service-role surface is added here. FAIL-CLOSED:
// when a Circle or membership read fails, every members-only row is withheld.

type Db = object
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const untyped = (db: Db) => db as unknown as { from: (t: string) => any }

interface AudienceRow {
  visibility?: string | null
  scope_id?: string | null
}

const isMembersOnly = (row: AudienceRow): row is { visibility: 'group'; scope_id: string } =>
  row.visibility === 'group' && typeof row.scope_id === 'string' && row.scope_id.length > 0

/**
 * Of these scope ids, the closed Circles this viewer holds no place in. `viewerProfileId` null is a
 * signed-out visitor, who holds a place nowhere. Returns null when the answer could not be read.
 */
export async function closedCirclesShutTo(
  db: Db,
  scopeIds: readonly string[],
  viewerProfileId: string | null,
): Promise<Set<string> | null> {
  const ids = [...new Set(scopeIds)]
  if (ids.length === 0) return new Set()
  try {
    const { data: circles, error } = await untyped(db).from('circles').select('id, access, host_id, space_id').in('id', ids)
    if (error || !Array.isArray(circles)) return null
    const closed = (circles as Array<{ id: string; access?: string | null; host_id?: string | null; space_id?: string | null }>).filter(
      (c) => (c.access ?? 'open') !== 'open' && !(viewerProfileId && c.host_id === viewerProfileId),
    )
    if (closed.length === 0) return new Set()
    const shut = new Set(closed.map((c) => c.id))
    if (!viewerProfileId) return shut
    // Whoever runs the Circle reads it with no membership row (private.runs_circle, 20270402040200).
    const stewarded = await spacesStewardedBy(db, closed.flatMap((c) => (c.space_id ? [c.space_id] : [])), viewerProfileId)
    for (const c of closed) if (c.space_id && stewarded.has(c.space_id)) shut.delete(c.id)
    if (shut.size === 0) return shut
    const { data: mine, error: memberError } = await untyped(db)
      .from('memberships')
      .select('circle_id')
      .eq('profile_id', viewerProfileId)
      .eq('status', 'active')
      .in('circle_id', [...shut])
    if (memberError || !Array.isArray(mine)) return null
    for (const m of mine as Array<{ circle_id: string }>) shut.delete(m.circle_id)
    return shut
  } catch {
    return null
  }
}

/** The seats that run a Space's Circles. The same three private.can_write_space_content names. */
const STEWARD_ROLES = ['editor', 'moderator', 'admin']

/**
 * Of these Spaces, the ones this person stewards: an active Space, never the platform root, that
 * they own or hold an active editor, moderator or admin seat on. FAIL-CLOSED: a read that fails
 * gives nobody stewardship, so a Host and a member are still answered and a steward is refused.
 */
async function spacesStewardedBy(db: Db, spaceIds: readonly string[], profileId: string): Promise<Set<string>> {
  const ids = [...new Set(spaceIds)]
  const mine = new Set<string>()
  if (ids.length === 0) return mine
  try {
    const { data: spaces, error } = await untyped(db).from('spaces').select('id, type, status, owner_profile_id').in('id', ids)
    if (error || !Array.isArray(spaces)) return mine
    const live = (spaces as Array<{ id: string; type?: string | null; status?: string | null; owner_profile_id?: string | null }>).filter(
      (s) => s.type !== 'root' && s.status === 'active',
    )
    if (live.length === 0) return mine
    const { data: seats, error: seatError } = await untyped(db)
      .from('space_members')
      .select('space_id')
      .eq('profile_id', profileId)
      .eq('status', 'active')
      .in('role', STEWARD_ROLES)
      .in('space_id', live.map((s) => s.id))
    if (seatError || !Array.isArray(seats)) return mine
    const seated = new Set((seats as Array<{ space_id: string }>).map((r) => r.space_id))
    for (const s of live) if (s.owner_profile_id === profileId || seated.has(s.id)) mine.add(s.id)
    return mine
  } catch {
    return new Set()
  }
}

/**
 * Does this person run this Circle? Twin of private.runs_circle (20270402040200): its Host, or the
 * owner or an active editor, moderator or admin seat of the active, non-root Space that owns it.
 * Platform staff are not included. FAIL-CLOSED: false when the Circle or a seat cannot be read.
 */
export async function runsCircle(db: Db, circleId: string, profileId: string): Promise<boolean> {
  if (!circleId || !profileId) return false
  try {
    const { data, error } = await untyped(db).from('circles').select('id, host_id, space_id').eq('id', circleId).maybeSingle()
    if (error || !data) return false
    const circle = data as { host_id?: string | null; space_id?: string | null }
    if (circle.host_id === profileId) return true
    if (!circle.space_id) return false
    return (await spacesStewardedBy(db, [circle.space_id], profileId)).has(circle.space_id)
  } catch {
    return false
  }
}

/**
 * Drop the members-only posts of closed Circles this viewer holds no place in. Every other row is
 * returned untouched and in order. No read at all when no row is members-only.
 */
export async function keepPostsViewerMayRead<T extends AudienceRow>(
  db: Db,
  rows: readonly T[],
  viewerProfileId: string | null,
): Promise<T[]> {
  const scoped = rows.filter(isMembersOnly)
  if (scoped.length === 0) return [...rows]
  // isMembersOnly has already shown each scope_id is a non-empty string; a generic row does not carry that through filter().
  const scopeIds = scoped.flatMap((r) => (typeof r.scope_id === 'string' ? [r.scope_id] : []))
  const shut = await closedCirclesShutTo(db, scopeIds, viewerProfileId)
  if (shut === null) return rows.filter((r) => !isMembersOnly(r))
  return rows.filter((r) => !(isMembersOnly(r) && shut.has(r.scope_id)))
}

/**
 * How many of this author's top-level posts the viewer may not read, so a public count can leave
 * them out. 0 when the author has no members-only post in a closed Circle shut to the viewer.
 */
export async function countPostsShutTo(db: Db, authorId: string, viewerProfileId: string | null): Promise<number> {
  try {
    const { data, error } = await untyped(db)
      .from('posts')
      .select('scope_id, visibility')
      .eq('author_id', authorId)
      .eq('visibility', 'group')
      .is('parent_id', null)
      .is('hidden_at', null)
      .limit(1000)
    if (error || !Array.isArray(data)) return 0
    const rows = data as AudienceRow[]
    return rows.length - (await keepPostsViewerMayRead(db, rows, viewerProfileId)).length
  } catch {
    return 0
  }
}

/**
 * The number a profile prints beside "Posts", for this viewer: the author's top-level, visible
 * posts, less the members-only ones of closed Circles the viewer holds no place in. It is the count
 * of what the Posts tab lists for the same viewer (components/feed/profile-posts.tsx applies
 * keepPostsViewerMayRead to the same rows), so the number says nothing the list does not.
 * `db` is the page's service-role client. 0 when the count cannot be read.
 */
export async function profilePostCount(db: Db, authorId: string, viewerProfileId: string | null): Promise<number> {
  try {
    const { count, error } = await (untyped(db).from('posts') as {
      select: (cols: string, opts: { count: 'exact'; head: true }) => any // eslint-disable-line @typescript-eslint/no-explicit-any
    })
      .select('id', { count: 'exact', head: true })
      .eq('author_id', authorId)
      .is('parent_id', null)
      .is('hidden_at', null)
    if (error || typeof count !== 'number') return 0
    return Math.max(0, count - (await countPostsShutTo(db, authorId, viewerProfileId)))
  } catch {
    return 0
  }
}

/** The members-only posts a delete hid, so they can be shown again if the delete then fails. */
export interface HiddenCirclePosts { circleIds: string[]; at: string }

/**
 * Hide the members-only posts of these Circles, for the Circles that are closed, because the Circles are about to be
 * deleted (LIVE-4622). A post with no Circle left is read by every rule above as open, so a private post would turn
 * public the moment its Circle went. Hidden the way moderation hides a post, which every reader already honours, so
 * nothing is erased. An open Circle's posts are left alone. Null when a read or the write failed: do not delete then.
 */
export async function hidePostsOfClosedCircles(db: Db, circleIds: readonly string[], hiddenBy: string | null): Promise<HiddenCirclePosts | null> {
  const hidden: HiddenCirclePosts = { circleIds: [], at: new Date().toISOString() }
  try {
    for (let i = 0; i < circleIds.length; i += 200) {
      const { data, error } = await untyped(db).from('circles').select('id, access').in('id', circleIds.slice(i, i + 200))
      if (error || !Array.isArray(data)) throw new Error('circle read failed')
      const closed = (data as Array<{ id: string; access?: string | null }>).filter((c) => (c.access ?? 'open') !== 'open').map((c) => c.id)
      if (closed.length === 0) continue
      const { error: hideError } = await untyped(db)
        .from('posts')
        .update({ hidden_at: hidden.at, hidden_by: hiddenBy })
        .in('scope_id', closed)
        .eq('visibility', 'group')
        .is('hidden_at', null)
      if (hideError) throw new Error('post hide failed')
      hidden.circleIds.push(...closed)
    }
    return hidden
  } catch (err) {
    console.error('[circle posts] not hidden before a delete', err)
    await showPostsAgain(db, hidden)
    return null
  }
}

/** Undo hidePostsOfClosedCircles when the delete it was for did not happen. Only the posts it hid come back. */
export async function showPostsAgain(db: Db, hidden: HiddenCirclePosts): Promise<void> {
  for (let i = 0; i < hidden.circleIds.length; i += 200) {
    const { error } = await untyped(db)
      .from('posts')
      .update({ hidden_at: null, hidden_by: null })
      .in('scope_id', hidden.circleIds.slice(i, i + 200))
      .eq('hidden_at', hidden.at)
    if (error) console.error('[circle posts] still hidden after a delete that failed', { circleIds: hidden.circleIds, error: error.message })
  }
}
