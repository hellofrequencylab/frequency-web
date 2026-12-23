// SPACE ROSTER MANAGEMENT — the People module for a Space (Entity Management Overhaul EM2-2, the
// People slice; ENTITY-SPACES-SYSTEM §3.2, the team layer). The gated server actions an owner /
// admin uses to manage who is on a Space and the role each one holds: change a member's role along
// the per-Space ladder, remove a member, suspend / reactivate a member, and the BULK variants
// (multi-select role change / removal / suspend).
//
// SHAPE (mirrors lib/spaces/invites.ts): the PURE helpers (id-list normalization, the
// owner-protection guard, the assignable-role gate) have no Supabase/Next imports, so they are fully
// unit-testable (lib/spaces/roster.test.ts). The membership PRIMITIVES they call (updateSpaceMember
// Role / setSpaceMemberStatus / removeSpaceMember) live in lib/spaces/membership.ts; this module is
// the AUTHORIZATION seam over them. It has NO 'use server' directive (so it can ALSO export the pure
// helpers + the action implementations the test imports). The thin 'use server' wrappers the CLIENT
// roster surface calls live in lib/spaces/roster-actions.ts.
//
// AUTHORITY (P5 — the server is the authority for every gate, RE-CHECKED in every action, not just on
// the page): every action re-resolves getSpaceCapabilities for the CALLER on the TARGET Space and
// requires canManageMembers (owner / admin). A non-manager, an anonymous caller, or a missing Space is
// rejected fail-closed; nothing is written. The Space OWNER (spaces.owner_profile_id) holds no
// space_members row and is all-powerful on their own Space, so an owner is NEVER a valid target — the
// guard rejects acting on the owner's profile id, so ownership can never be removed or downgraded
// here (ownership transfer is the platform-admin lifecycle surface, EM1-6, out of this slice).
//
// SCOPE NOTE: this slice is Spaces-only (practitioner + organization priority). The cross-entity
// generalization (one roster module for circle / hub / nexus / event) is a later slice (EM1-5); this
// owns the Space People module against the existing space_members ladder, no schema change.

import { getMyProfileId } from '@/lib/auth'
import { withdrawRosterInvites } from '@/lib/spaces/invites'
import { getSpaceById } from '@/lib/spaces/store'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import {
  isSpaceRole,
  readSpaceMembershipFresh,
  spaceRoleRank,
  updateSpaceMemberRole,
  setSpaceMemberStatus,
  removeSpaceMember,
  type SpaceRole,
} from '@/lib/spaces/membership'
import { checkSeatForOperatorInvite, operatorRoleConsumesSeat } from '@/lib/spaces/seats'
import { type ActionResult, ok, fail } from '@/lib/action-result'

// A hard cap on a bulk operation so a malformed / hostile selection can never fan out an unbounded
// number of writes in one action.
const MAX_BULK = 200

// ── PURE: validation + the owner-protection guard (no IO, fully testable) ───────────────────────

/** Coerce a raw value to a clean, de-duped list of profile ids: keeps non-empty strings, trims,
 *  drops blanks + duplicates, caps the count. Anything non-array (or non-string entries) yields []
 *  (fail-closed — a malformed selection acts on no one). Pure. */
export function normalizeProfileIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  for (const item of raw) {
    if (typeof item !== 'string') continue
    const id = item.trim()
    if (id) seen.add(id)
    if (seen.size >= MAX_BULK) break
  }
  return [...seen]
}

/** Whether `profileId` is a valid TARGET to manage on a Space owned by `ownerProfileId`. The Space
 *  owner is never a manageable target (they hold no member row and are all-powerful on their own
 *  Space, so a role-change / remove / suspend can never touch ownership). A blank id is also invalid.
 *  Pure + fail-closed. */
export function isManageableTarget(
  profileId: string | null | undefined,
  ownerProfileId: string | null | undefined,
): boolean {
  if (typeof profileId !== 'string' || !profileId.trim()) return false
  return !ownerProfileId || profileId !== ownerProfileId
}

// ── The shared gate: resolve the caller's manage authority on a Space ────────────────────────────

/** Re-resolve the caller's manage authority on a Space (P5 — every action gates here, never trusts
 *  the page). Returns the resolved Space + the caller's profile id on success, or an ActionResult
 *  error to return directly. Fail-closed: an anonymous caller, a missing Space, or a caller without
 *  canManageMembers (owner / admin) is rejected and nothing downstream runs. */
async function requireManager(
  spaceId: string,
): Promise<{ ownerProfileId: string | null; callerId: string } | { error: string }> {
  const callerId = await getMyProfileId()
  if (!callerId) return { error: 'Sign in to manage members.' }

  const space = await getSpaceById(spaceId)
  if (!space || space.id !== spaceId || space.status !== 'active') return { error: 'Space not found.' }

  const caps = await getSpaceCapabilities(space, callerId, { freshMembership: true })
  if (!caps.canManageMembers)
    return { error: 'You do not have permission to manage members for this space.' }

  return { ownerProfileId: space.ownerProfileId ?? null, callerId }
}

// ── PUBLIC SERVER ACTIONS (all gated / validated server-side) ───────────────────────────────────

/**
 * Change ONE member's role along the per-Space ladder (viewer / editor / moderator / admin). Gated on
 * canManageMembers (owner / admin), re-checked here. Rejects an unknown role and rejects targeting the
 * Space owner (ownership is not a member role). Returns ActionResult. Fail-closed on permission.
 */
export async function setMemberRole(
  spaceId: string,
  profileId: string,
  role: SpaceRole,
): Promise<ActionResult> {
  const gate = await requireManager(spaceId)
  if ('error' in gate) return fail(gate.error)

  if (!isSpaceRole(role)) return fail('Pick a role from the list.')
  if (!isManageableTarget(profileId, gate.ownerProfileId))
    return fail('You cannot change the role of the space owner.')

  const current = await readSpaceMembershipFresh(spaceId, profileId)
  if (!current || current.status === 'invited') return fail('Refresh the team and try again.')
  if (current.status === 'active' && operatorRoleConsumesSeat(role) && !operatorRoleConsumesSeat(current.role)) {
    const seatCheck = await checkSeatForOperatorInvite(spaceId, role)
    if (!seatCheck.allowed) return fail(seatCheck.reason ?? 'This space has no operator seats left.')
  }
  // A pending higher role must not silently undo a demotion.
  if (spaceRoleRank(role) < spaceRoleRank(current.role) && !await withdrawRosterInvites(spaceId, profileId)) {
    return fail('Could not withdraw existing invites. Suspend access now, then try again.')
  }
  const latest = await requireManager(spaceId)
  if ('error' in latest || !isManageableTarget(profileId, latest.ownerProfileId)) return fail('Refresh the team and try again.')
  const okWrite = await updateSpaceMemberRole(spaceId, profileId, role, current)
  return okWrite ? ok() : fail('Could not change the role. Try again.')
}

/**
 * Remove ONE member from a Space (a hard delete of their membership row). Gated on canManageMembers,
 * re-checked here. Rejects targeting the Space owner (ownership cannot be removed here). Returns
 * ActionResult. Fail-closed on permission.
 */
export async function removeMember(spaceId: string, profileId: string): Promise<ActionResult> {
  const gate = await requireManager(spaceId)
  if ('error' in gate) return fail(gate.error)

  if (!isManageableTarget(profileId, gate.ownerProfileId))
    return fail('You cannot remove the space owner.')

  const current = await readSpaceMembershipFresh(spaceId, profileId)
  if (!current || !await withdrawRosterInvites(spaceId, profileId)) {
    return fail('Could not remove this member. Suspend access now, then try removing them again.')
  }
  const latest = await requireManager(spaceId)
  if ('error' in latest || !isManageableTarget(profileId, latest.ownerProfileId)) return fail('Refresh the team and try again.')
  const okWrite = await removeSpaceMember(spaceId, profileId, current)
  return okWrite ? ok() : fail('Could not remove this member. Suspend access now, then try removing them again.')
}

/**
 * Suspend ONE member: keep their row for history but strip their authority (a suspended membership
 * confers no role, see getSpaceCapabilities). Gated on canManageMembers, re-checked here. Rejects
 * targeting the Space owner. Returns ActionResult. Fail-closed on permission.
 */
export async function suspendMember(spaceId: string, profileId: string): Promise<ActionResult> {
  const gate = await requireManager(spaceId)
  if ('error' in gate) return fail(gate.error)

  if (!isManageableTarget(profileId, gate.ownerProfileId))
    return fail('You cannot suspend the space owner.')

  const current = await readSpaceMembershipFresh(spaceId, profileId)
  if (!current || current.status === 'invited') return fail('Refresh the team and try again.')
  const okWrite = await setSpaceMemberStatus(spaceId, profileId, 'suspended', current)
  return okWrite ? ok() : fail('Could not suspend the member. Try again.')
}

/**
 * Reactivate ONE suspended member (flip their status back to active, restoring their role's
 * authority). Gated on canManageMembers, re-checked here. Rejects targeting the Space owner. Returns
 * ActionResult. Fail-closed on permission.
 */
export async function reactivateMember(spaceId: string, profileId: string): Promise<ActionResult> {
  const gate = await requireManager(spaceId)
  if ('error' in gate) return fail(gate.error)

  if (!isManageableTarget(profileId, gate.ownerProfileId))
    return fail('You cannot change the space owner.')

  // Re-enabling an operator consumes a seat. An unreadable or pending seat is never
  // permission to activate it. A changed row must be checked again against the new role.
  const current = await readSpaceMembershipFresh(spaceId, profileId)
  if (!current || current.status === 'invited') return fail('Refresh the team and try again.')
  if (current.status === 'suspended' && operatorRoleConsumesSeat(current.role)) {
    const check = await checkSeatForOperatorInvite(spaceId, current.role)
    if (!check.allowed) return fail(check.reason ?? 'This space has no operator seats left.')
  }
  const latest = await requireManager(spaceId)
  if ('error' in latest || !isManageableTarget(profileId, latest.ownerProfileId)) return fail('Refresh the team and try again.')
  const okWrite = await setSpaceMemberStatus(spaceId, profileId, 'active', current)
  return okWrite ? ok() : fail('Could not reactivate the member. Try again.')
}

/** The bulk operations a multi-select supports: change role, remove, suspend, or reactivate. */
export type BulkRosterOp =
  | { kind: 'role'; role: SpaceRole }
  | { kind: 'remove' }
  | { kind: 'suspend' }
  | { kind: 'reactivate' }

/** The outcome of a bulk operation: how many of the selected members it changed, and how many were
 *  skipped (the owner, or a write that failed). */
export interface BulkRosterResult {
  changed: number
  skipped: number
}

/**
 * Apply one operation to a MULTI-SELECT of members in a single Space (the bulk ops the roster's
 * multi-select offers). Recheck the manager before each selection, including when an earlier
 * write revoked the caller's own seat; then each selected member is processed with the SAME owner-protection
 * + write the single-member actions use, so a bulk op can never do what a single op cannot. The Space
 * owner is silently skipped (counted in `skipped`), never acted on. An unknown role on a bulk role
 * change is rejected up front (nothing is written). Returns a per-batch tally; partial success is
 * reported honestly (changed vs skipped). Fail-closed on permission.
 */
export async function bulkRosterOp(
  spaceId: string,
  profileIds: string[],
  op: BulkRosterOp,
): Promise<ActionResult<BulkRosterResult>> {
  const gate = await requireManager(spaceId)
  if ('error' in gate) return fail(gate.error)

  if (op.kind === 'role' && !isSpaceRole(op.role)) return fail('Pick a role from the list.')

  const ids = normalizeProfileIds(profileIds)
  if (ids.length === 0) return fail('Select at least one member.')

  let changed = 0
  let skipped = 0
  for (const profileId of ids) {
    // Use the single-row actions, including their fresh manager, seat and owner checks.
    // Each completed write is visible to the next check, even after self-suspension.
    let result: ActionResult
    switch (op.kind) {
      case 'role': result = await setMemberRole(spaceId, profileId, op.role); break
      case 'remove': result = await removeMember(spaceId, profileId); break
      case 'suspend': result = await suspendMember(spaceId, profileId); break
      case 'reactivate': result = await reactivateMember(spaceId, profileId); break
      default: return fail('Choose a team action.')
    }
    if ('data' in result) changed += 1
    else skipped += 1
  }

  return ok({ changed, skipped })
}
