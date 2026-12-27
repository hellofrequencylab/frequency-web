// The network-FOLLOW ledger (ENTITY-SPACES-BUILD §A.4). The library behind the FollowSpaceButton:
//   space_follows: one row per (space_id, follower_profile_id) — a signed-in member follows a
//   networked Space. The relationship persists here (so a reload remembers it), feeds the
//   "Following" filter on the /spaces directory, and later the feed.
//
// Backed by the service-role admin client (the table is in the generated DB types, so access is
// fully typed; mirrors lib/spaces/membership.ts). The server is the authority: the writes
// (followSpace / unfollowSpace) re-check auth via getMyProfileId, and the reads fail-safe (false / 0
// / []) so a missing table or any error degrades quietly rather than throwing.
//
// SHAPE: this module has NO 'use server' directive, so it can ALSO export the read helpers the
// directory + button resolve server-side and the types the surfaces import. The thin 'use server'
// wrappers the CLIENT button calls live in lib/spaces/follows-actions.ts (a server-action module
// must export only async functions, so these read helpers cannot live there). SERVER components
// import the reads straight from here.
//
// Following is DISTINCT from membership: a member can follow a Space without joining it (space_members)
// and join without following. This file never touches space_members.

import { revalidatePath } from 'next/cache'
import { routeNotification } from '@/lib/notifications/router'
import { createAdminClient } from '@/lib/supabase/admin'
import { getMyProfileId } from '@/lib/auth'
import { getSpaceById } from '@/lib/spaces/store'
import { type ActionResult, ok, fail } from '@/lib/action-result'

// ── The typed query builder ───────────────────────────────────────────────────────────────────────

/** The typed admin-client `space_follows` builder. */
function followsTable() {
  return createAdminClient().from('space_follows')
}

// ── Writes (server actions; authenticated member) ─────────────────────────────────────────────────

/**
 * Follow a Space as the signed-in member. IDEMPOTENT: upserts on the (space_id, follower_profile_id)
 * unique key, so following an already-followed Space is a no-op success rather than a duplicate or
 * an error. Re-checks auth (getMyProfileId) and confirms the Space exists. Revalidates the directory
 * + the Space profile so the follower count + "Following" filter reflect the change.
 */
export async function followSpace(spaceId: string): Promise<ActionResult> {
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Sign in to follow a space.')

  const space = await getSpaceById(spaceId)
  if (!space) return fail('Space not found.')

  // A brand-new follow tells the owner (LIVE-2366); a re-follow of a Space already followed does not.
  let alreadyFollowing = false
  try {
    const { data: prior } = await followsTable()
      .select('id')
      .eq('space_id', spaceId)
      .eq('follower_profile_id', profileId)
      .maybeSingle()
    alreadyFollowing = !!prior
  } catch {
    alreadyFollowing = true // unreadable: stay quiet rather than risk a duplicate notice
  }

  try {
    const { error } = await followsTable()
      .upsert(
        { space_id: spaceId, follower_profile_id: profileId },
        { onConflict: 'space_id,follower_profile_id' },
      )
      .select('id')
      .maybeSingle()
    if (error) return fail('Could not follow this space. Try again.')
  } catch {
    return fail('Could not follow this space. Try again.')
  }

  if (!alreadyFollowing && space.ownerProfileId && space.ownerProfileId !== profileId) {
    await routeNotification('community.joined', { profileId: space.ownerProfileId }, {
      actorId: profileId,
      kind: 'space',
      name: space.name,
      // notifications.reference_id is a uuid column: the Space id, never the slug (SCAN-1591; a slug
      // dead-lettered every follow notice, 12-04 and 12-09). The bell routes a Space id to Spaces you run.
      reference: space.id,
    }).catch(() => {})
  }

  // EMAIL-136: the follow note was shown (switch on), so the Space may welcome its new follower.
  if (!alreadyFollowing && space.ownerProfileId !== profileId) {
    const { signalSpaceFollow } = await import('@/lib/spaces/space-signals')
    await signalSpaceFollow({ spaceId: space.id, profileId, spaceName: space.name }).catch(() => {})
  }

  revalidatePath(`/spaces/${space.slug}`, 'layout')
  revalidatePath('/spaces/directory')
  return ok()
}

/**
 * Unfollow a Space as the signed-in member. IDEMPOTENT: deleting a follow that isn't there is a
 * no-op success. Re-checks auth (getMyProfileId) and confirms the Space exists. Revalidates the
 * directory + the Space profile.
 */
export async function unfollowSpace(spaceId: string): Promise<ActionResult> {
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Sign in to manage who you follow.')

  const space = await getSpaceById(spaceId)
  if (!space) return fail('Space not found.')

  try {
    const { error } = await followsTable()
      .delete()
      .eq('space_id', spaceId)
      .eq('follower_profile_id', profileId)
    if (error) return fail('Could not unfollow this space. Try again.')
  } catch {
    return fail('Could not unfollow this space. Try again.')
  }

  revalidatePath(`/spaces/${space.slug}`, 'layout')
  revalidatePath('/spaces/directory')
  return ok()
}

// ── Reads (fail-safe; server components resolve these directly) ────────────────────────────────────

/** Whether `profileId` currently follows the Space. Service-role read; FAIL-SAFE (false on any error
 *  or a missing profile), so the button defaults to the un-followed state rather than throwing. */
export async function isFollowing(spaceId: string, profileId: string | null): Promise<boolean> {
  if (!profileId) return false
  try {
    const { data, error } = await followsTable()
      .select('id')
      .eq('space_id', spaceId)
      .eq('follower_profile_id', profileId)
      .maybeSingle()
    if (error || !data) return false
    return true
  } catch {
    return false
  }
}

/** The profile ids of everyone who FOLLOWS a Space (the audience to notify on a new post). Service-role
 *  read; FAIL-SAFE (empty array on any error). Bounded is not applied here — a fan-out caller should cap. */
export async function listSpaceFollowerIds(spaceId: string): Promise<string[]> {
  try {
    const result = await followsTable().select('follower_profile_id').eq('space_id', spaceId)
    if (result.error || !result.data) return []
    return result.data
      .map((r) => r.follower_profile_id)
      .filter((id): id is string => typeof id === 'string' && id.length > 0)
  } catch {
    return []
  }
}

/** The set of Space ids `profileId` follows — the input to the directory's "Following" filter.
 *  Service-role read; FAIL-SAFE (empty set on a missing profile or any error). */
export async function listFollowedSpaceIds(profileId: string | null): Promise<Set<string>> {
  const ids = new Set<string>()
  if (!profileId) return ids
  try {
    const result = await followsTable().select('space_id').eq('follower_profile_id', profileId)
    if (result.error || !result.data) return ids
    for (const row of result.data) ids.add(row.space_id)
    return ids
  } catch {
    return ids
  }
}
