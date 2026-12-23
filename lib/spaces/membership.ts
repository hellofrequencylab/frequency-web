// Per-Space membership + the space-role LADDER (ENTITY-SPACES-BUILD §0, Epic 0.2; ENTITY-SPACES-
// SYSTEM §3.2). Who belongs to a Space (`space_members`), with what role, independent per Space.
// A person's role in Space A is unrelated to Space B — isolation is the whole point.
//
// This file is two halves:
//   1. The PURE role ladder (SPACE_ROLES, spaceRoleRank, atLeastSpaceRole) —
//      framework-independent, no Supabase/Next imports, fully unit-testable. Mirrors the ascending
//      ladder in the CHECK constraint (20260711010000_space_members.sql).
//   2. The SERVER seam (getSpaceMembership / listSpaceMembers + the add/update/remove helpers) —
//      service-role admin-client reads/writes, like the CRM layer and lib/stewardships.ts. The
//      `space_members` table is not in the generated DB types yet, so the queries use the untyped-
//      client cast (the repo convention for not-yet-typed tables, ADR-246 — see lib/page-settings
//      /store.ts, lib/stewardships.ts).
//
// Writes are SERVER-MEDIATED only (no client RLS write policy): an operator surface calls these
// helpers behind app-authz, exactly like the CRM tables. The capability layer that combines the
// Space OWNER (spaces.owner_profile_id) with a member's role lives in lib/spaces/entitlements.ts
// (getSpaceCapabilities); this file is the membership primitive it reads.

// ── `import 'server-only'` IS THE POINT OF THE LINE BELOW, NOT DECORATION (LIVE-037) ──────────
// A prose header describing two halves enforced nothing; the browser got both. The directive
// makes a client import of the server seam a BUILD FAILURE that names the importer.
import 'server-only'
import { cache } from 'react'
import { createAdminClient } from '@/lib/supabase/admin'

// The pure role ladder lives in ./membership-core (dependency-free, per the split this file's
// header always described). Re-exported here so every existing server caller is unchanged;
// CLIENT code must import from ./membership-core.
export { SPACE_ROLES, isSpaceRole, isSpaceMemberStatus, spaceRoleRank, atLeastSpaceRole } from './membership-core'
export type { SpaceRole, SpaceMemberStatus, SpaceMembership } from './membership-core'
import { isSpaceRole, isSpaceMemberStatus } from './membership-core'
import type { SpaceRole, SpaceMemberStatus, SpaceMembership } from './membership-core'

// ── The server seam (typed admin client) ──────────────────────────────────────────────────

type MemberRow = {
  id: string
  space_id: string
  profile_id: string
  role: string
  status: string
  invited_by: string | null
  created_at: string
}

const MEMBER_COLS = 'id, space_id, profile_id, role, status, invited_by, created_at'

/** The typed `space_members` query builder. */
function membersTable() {
  return createAdminClient().from('space_members')
}

/** Map a raw row to a typed SpaceMembership, fail-closed: an unknown role/status drops the row
 *  (returns null) so a future enum value the build doesn't know never grants authority. */
function mapMember(r: MemberRow): SpaceMembership | null {
  if (!isSpaceRole(r.role) || !isSpaceMemberStatus(r.status)) return null
  return {
    id: r.id,
    spaceId: r.space_id,
    profileId: r.profile_id,
    role: r.role,
    status: r.status,
    invitedBy: r.invited_by,
    createdAt: r.created_at,
  }
}

/** This profile's membership in a Space, or null if they aren't a member. Service-role read
 *  (works regardless of RLS context); FAIL-SAFE (null on any error). Does NOT count the Space
 *  owner — owners have no row; combine via getSpaceCapabilities (lib/spaces/entitlements.ts).
 *
 *  REQUEST-CACHED (React.cache) on (spaceId, profileId): the manage-access resolve reads a viewer's
 *  membership several times per request — resolveSpaceManageAccess calls getSpaceCapabilities, and the
 *  rail bundle / getters call getSpaceCapabilities AGAIN for the same viewer — so without the cache one
 *  rail open fired the same membership query 2x+. The cache collapses them to a single read (perf), and
 *  is appropriate for rendering. Permission-sensitive observations use readSpaceMembershipFresh
 *  before and after IO, because membership can be revoked during a long request. */
/** Uncached canonical read for revocation-sensitive gates; never infer staff/network authority. */
export async function readSpaceMembershipFresh(
  spaceId: string,
  profileId: string,
): Promise<SpaceMembership | null> {
  try {
    const { data, error } = await membersTable()
      .select(MEMBER_COLS)
      .eq('space_id', spaceId)
      .eq('profile_id', profileId)
      .maybeSingle()
    if (error || !data) return null
    return mapMember(data)
  } catch {
    return null
  }
}

export const getSpaceMembership = cache(readSpaceMembershipFresh)

// PostgREST returns at most this many rows for one read (max_rows, supabase/config.toml), so a longer team is read in
// pages. The ceiling only bounds a runaway read.
const TEAM_PAGE = 1000
const TEAM_MAX = 50_000

/** Every membership row of a Space (any status), newest first, or NULL when any page could not be read, so a surface
 *  can say so (listSpaceMembers `onUnreadable`) instead of showing a short team as the whole one. Unknown roles/statuses are dropped (fail-closed). */
async function readSpaceMembers(spaceId: string): Promise<SpaceMembership[] | null> {
  try {
    const out: SpaceMembership[] = []
    for (let from = 0; from < TEAM_MAX; from += TEAM_PAGE) {
      const page = membersTable()
        .select(MEMBER_COLS)
        .eq('space_id', spaceId)
        .order('created_at', { ascending: false })
        .order('id')
      const { data, error } = await (from === 0 ? page : page.range(from, from + TEAM_PAGE - 1))
      if (error || !data) return null
      for (const r of data) {
        const m = mapMember(r)
        if (m) out.push(m)
      }
      if (data.length < TEAM_PAGE) break
    }
    return out
  } catch {
    return null
  }
}

/** Every membership row of a Space (any status), newest first. FAIL-SAFE (empty array on any error); a surface that
 *  shows the team passes `onUnreadable` so it can tell an empty team from one that could not be read. */
export async function listSpaceMembers(spaceId: string, opts: { onUnreadable?: () => void } = {}): Promise<SpaceMembership[]> {
  const members = await readSpaceMembers(spaceId)
  if (members === null) opts.onUnreadable?.()
  return members ?? []
}

/** A Space's team as names: the owner and every active member, each with a display name. The
 *  people an item thread is shared with (LIVE-2527), so the only people @ offers there and the
 *  only names a thread shows. Service-role read of names only; FAIL-SAFE (empty on any error). */
export async function listSpaceTeam(spaceId: string): Promise<{ profileId: string; name: string }[]> {
  try {
    const admin = createAdminClient()
    const [{ data: space }, { data: members }] = await Promise.all([
      admin.from('spaces').select('owner_profile_id').eq('id', spaceId).maybeSingle(),
      admin.from('space_members').select('profile_id').eq('space_id', spaceId).eq('status', 'active'),
    ])
    const ids = [...new Set([space?.owner_profile_id, ...(members ?? []).map((m) => m.profile_id)].filter((v): v is string => !!v))]
    if (ids.length === 0) return []
    const { data: profiles } = await admin.from('profiles').select('id, display_name').in('id', ids)
    const names = new Map((profiles ?? []).map((p) => [p.id, p.display_name?.trim() || 'Someone']))
    return ids.map((id) => ({ profileId: id, name: names.get(id) ?? 'Someone' }))
  } catch {
    return []
  }
}

/** Keep the Space's team room in step with the team (LIVE-2529). Imported lazily so the room code
 *  never loads for a read of this module, and awaited so a serverless return cannot drop it.
 *  ensureSpaceTeamRoom never throws: a room failure never fails a membership change. */
async function syncTeamRoom(spaceId: string): Promise<void> {
  const { ensureSpaceTeamRoom } = await import('./team-room')
  await ensureSpaceTeamRoom(createAdminClient(), spaceId)
}

/** Give each of these Spaces its team room if it has none yet (LIVE-2529 backfill, run after a
 *  "Spaces you run" render for the Spaces the viewer runs). A re-run writes nothing. */
export async function syncSpaceTeamRooms(spaceIds: readonly string[]): Promise<void> {
  for (const id of spaceIds) await syncTeamRoom(id)
}

/** Add (or re-activate) a member of a Space at a role. Service-role write, server-mediated (call
 *  behind app-authz). Upserts on the (space_id, profile_id) unique key, so re-adding a person
 *  updates their role/status rather than erroring. Returns the resulting membership, or null on
 *  failure. */
export async function addSpaceMember(input: {
  spaceId: string
  profileId: string
  role?: SpaceRole
  status?: SpaceMemberStatus
  invitedBy?: string | null
  /** Invite acceptance supplies its observed seat or null. Never overwrite a concurrent role change. */
  expected?: SpaceMembership | null
}): Promise<SpaceMembership | null> {
  const role: SpaceRole = isSpaceRole(input.role) ? input.role : 'viewer'
  const status: SpaceMemberStatus = isSpaceMemberStatus(input.status) ? input.status : 'active'
  try {
    const payload = {
      space_id: input.spaceId,
      profile_id: input.profileId,
      role,
      status,
      invited_by: input.invitedBy ?? null,
    }
    const { expected } = input
    if (expected?.status === 'suspended') return null
    const write = expected === undefined
      ? membersTable().upsert(payload, { onConflict: 'space_id,profile_id' })
      : expected === null
        ? membersTable().insert(payload)
        : membersTable().update({ role, status, invited_by: payload.invited_by })
            .eq('space_id', input.spaceId).eq('profile_id', input.profileId)
            .eq('id', expected.id).eq('role', expected.role).eq('status', expected.status)
    const { data, error } = await write.select(MEMBER_COLS).maybeSingle()
    if (error || !data) return null
    await syncTeamRoom(input.spaceId)
    return mapMember(data)
  } catch {
    return null
  }
}

/** Change an existing member's role. Service-role write, server-mediated. Returns true on success.
 *  An unknown role is rejected (fail-closed) before any write. */
export async function updateSpaceMemberRole(
  spaceId: string,
  profileId: string,
  role: SpaceRole,
  expected?: SpaceMembership,
): Promise<boolean> {
  if (!isSpaceRole(role)) return false
  try {
    const write = membersTable().update({ role })
      .eq('space_id', spaceId)
      .eq('profile_id', profileId)
    if (expected) write.eq('id', expected.id).eq('role', expected.role).eq('status', expected.status)
    const { data, error } = await write.select('id').maybeSingle()
    if (error || !data) return false
    await syncTeamRoom(spaceId)
    return true
  } catch {
    return false
  }
}

/** Change an existing member's lifecycle status (active / suspended / invited). Service-role write,
 *  server-mediated. A SUSPEND retains the row for history but strips authority (only an ACTIVE
 *  membership confers a role, see getSpaceCapabilities); REACTIVATE flips it back to 'active'.
 *  Returns true on success. An unknown status is rejected (fail-closed) before any write. */
export async function setSpaceMemberStatus(
  spaceId: string,
  profileId: string,
  status: SpaceMemberStatus,
  expected?: SpaceMembership,
): Promise<boolean> {
  if (!isSpaceMemberStatus(status)) return false
  try {
    const write = membersTable().update({ status })
      .eq('space_id', spaceId)
      .eq('profile_id', profileId)
    if (expected) write.eq('id', expected.id).eq('role', expected.role).eq('status', expected.status)
    const { data, error } = await write.select('id').maybeSingle()
    if (error || !data) return false
    await syncTeamRoom(spaceId)
    return true
  } catch {
    return false
  }
}

/** Remove a member from a Space (a hard delete of the membership row). Service-role write,
 *  server-mediated. Returns true on success. The Space owner is not a member row, so this can
 *  never remove ownership. */
export async function removeSpaceMember(
  spaceId: string,
  profileId: string,
  expected?: SpaceMembership,
): Promise<boolean> {
  try {
    const write = membersTable().delete()
      .eq('space_id', spaceId)
      .eq('profile_id', profileId)
    if (expected) write.eq('id', expected.id).eq('role', expected.role).eq('status', expected.status)
    const { data, error } = await write.select('id').maybeSingle()
    if (error || !data) return false
    await syncTeamRoom(spaceId)
    return true
  } catch {
    return false
  }
}

// ── Place counts for a capped membership tier (rules in lib/spaces/membership-places.ts) ──

type CountQuery = PromiseLike<{ count: number | null; error: unknown }> & {
  eq: (col: string, val: string) => CountQuery
  is: (col: string, val: null) => CountQuery
  neq: (col: string, val: string) => CountQuery
  not: (col: string, op: 'is', val: null) => CountQuery
}

/** An exact head count of one tier's rows, for the caller to narrow. */
export function countTierRows(table: string, spaceId: string, tierId: string): CountQuery {
  const db = createAdminClient() as unknown as {
    from: (t: string) => { select: (c: string, o: { count: 'exact'; head: true }) => CountQuery }
  }
  return db.from(table).select('id', { count: 'exact', head: true }).eq('space_id', spaceId).eq('tier_id', tierId)
}

/** The waitlist rows in a Space, or belonging to one person, that hold an offered place. Empty when unreadable, which
 *  shows them as still waiting. */
export async function offeredMembershipIds(by: { spaceId: string } | { profileId: string }): Promise<Set<string>> {
  try {
    const [column, value] = 'spaceId' in by ? ['space_id', by.spaceId] : ['member_profile_id', by.profileId]
    const { data } = await createAdminClient()
      .from('space_memberships')
      .select('id')
      .eq(column, value)
      .eq('status', 'waitlist')
      .not('place_offered_at', 'is', null)
      .limit(1000)
    return new Set((data ?? []).map((row) => row.id))
  } catch {
    return new Set()
  }
}
