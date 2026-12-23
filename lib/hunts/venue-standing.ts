/**
 * Venue standing for Hunts: may this person act for this venue Space right now?
 *
 * BOUNDARY (Path A). Team access is Path A's: `getCurrentTeamAccess(spaceId, feature?)` in
 * lib/spaces/team-access.ts on codex/frequency-operations. It is not on this branch and is not copied
 * or imported here. This file is the one seam Hunts asks instead, with the same answer for the same
 * facts: the Space is read now and must be `active`; the person must own it or hold a direct seat that
 * is `active`, read now and never from the request cache. When Path A's helper lands, the body of
 * `venueStandingNow` becomes one call to it (it reads the signed-in actor itself; every caller here
 * already passes the signed-in profile and nothing from the browser) and the four call sites stay.
 *
 * Every venue-staff action on a Hunt goes through it, in the request that writes:
 * - lib/hunts/partner-store.ts `isStewardNow`: accept, decline or withdraw a partnership, and who may be named in an invite.
 * - lib/hunts/redemption-store.ts `loadStationFacts`: hand over or void a reward, the review queue, a held-claim decision, the venue report.
 * - lib/hunts/staff-store.ts `loadStaffFacts`: credit a stop by hand at the door.
 * - lib/hunts/moderation-store.ts `loadModerationFacts`: pause, resume or close a Hunt the Space owns.
 * - lib/hunts/store.ts `authorizeHunt`: draft, publish and run a Hunt the Space owns (LIVE-4805), through
 *   `ownerSpaceRoleNow` below, which the three stores above share.
 *
 * What it does NOT grant: platform staff and a Network's central admin have no venue standing here.
 * An agreement binds the venue, so a person who acts for it has to belong to it. Hunt roles
 * (lib/hunts/authz.ts `grants`) and the support arm (`platformSupport`) are separate and unchanged.
 *
 * A member's own scan at a stop is a separate door with the same answer: a venue Space that is not
 * active closes its stops (lib/hunts/closures.ts, lib/hunts/live-closures.ts, and hunt_claim_apply in
 * migration 20270402120100), and they open again when the Space is active.
 */
import { spaceCapabilitiesFor } from '@/lib/spaces/entitlements'
import { readSpaceMembershipFresh } from '@/lib/spaces/membership'
import { getSpaceById } from '@/lib/spaces/store'
import { ownerSpaceRoleOf } from './authz'

// lib/spaces/entitlements.ts does not export the type by name, so it is read from the function that builds it.
type SpaceCapabilities = ReturnType<typeof spaceCapabilitiesFor>
type VenueStanding = SpaceCapabilities & { spaceId: string; spaceName: string }

/** The caller's standing in one venue Space, read now. Null when the Space is not active or the person has no active seat in it. */
export async function venueStandingNow(spaceId: string, profileId: string): Promise<VenueStanding | null> {
  if (!spaceId || !profileId) return null
  const space = await getSpaceById(spaceId)
  if (!space || space.id !== spaceId || space.status !== 'active') return null
  const isOwner = !!space.ownerProfileId && space.ownerProfileId === profileId
  let role: SpaceCapabilities['role'] = null
  if (!isOwner) {
    let seat: Awaited<ReturnType<typeof readSpaceMembershipFresh>> = null
    try {
      seat = await readSpaceMembershipFresh(spaceId, profileId)
    } catch {
      return null
    }
    if (!seat || seat.status !== 'active') return null
    role = seat.role
  }
  return { ...spaceCapabilitiesFor(isOwner, role), spaceId, spaceName: space.name }
}

/** `ownerSpaceRoleOf` (lib/hunts/authz.ts), read now for the Hunt's owner Space. A personal Hunt has none, and reads nothing. */
export async function ownerSpaceRoleNow(ownerSpaceId: string | null, profileId: string): Promise<'owner' | 'admin' | null> {
  return ownerSpaceId ? ownerSpaceRoleOf(await venueStandingNow(ownerSpaceId, profileId)) : null
}
