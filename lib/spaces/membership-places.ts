// PLACES ON A CAPPED MEMBERSHIP TIER. One server-side answer to "is there a place on this tier for this person?",
// read before a checkout is opened. A place is taken by an active membership, by a website guest who has paid and not yet
// signed in to claim it, and by someone on the waitlist who has been offered a place and has not paid yet. The counts are exact head counts, so a Space past 1,000 members still counts right.
//
// authz-delegated: counts only, no member details. Callers hold their own gate (the join action, the site join).

import { countTierRows as counting } from '@/lib/spaces/membership'

export { offeredMembershipIds } from '@/lib/spaces/membership'

const activeOn = (spaceId: string, tierId: string) =>
  counting('space_memberships', spaceId, tierId).eq('status', 'active')
const offeredOn = (spaceId: string, tierId: string) =>
  counting('space_memberships', spaceId, tierId).eq('status', 'waitlist').not('place_offered_at', 'is', null)

/** Whether this person already holds a place on the tier: a membership, or a place offered to them. */
async function holdsPlace(spaceId: string, tierId: string, profileId: string): Promise<boolean> {
  try {
    const reads = await Promise.all([
      activeOn(spaceId, tierId).eq('member_profile_id', profileId),
      offeredOn(spaceId, tierId).eq('member_profile_id', profileId),
    ])
    return reads.some(({ count, error }) => !error && (count ?? 0) > 0)
  } catch {
    return false
  }
}

/** Places taken on a tier, leaving out the ones `exceptProfileId` holds. Null when any count could not be read. */
export async function takenPlaces(spaceId: string, tierId: string, exceptProfileId?: string | null): Promise<number | null> {
  try {
    const members = activeOn(spaceId, tierId)
    const offered = offeredOn(spaceId, tierId)
    const reads = await Promise.all([
      exceptProfileId ? members.neq('member_profile_id', exceptProfileId) : members,
      exceptProfileId ? offered.neq('member_profile_id', exceptProfileId) : offered,
      counting('space_guest_memberships', spaceId, tierId).eq('status', 'active').is('claimed_profile_id', null),
    ])
    let total = 0
    for (const { count, error } of reads) {
      if (error || typeof count !== 'number') return null
      total += count
    }
    return total
  } catch {
    return null
  }
}

/** Whether this person can take a place. A tier with no limit is always open. `unknown` means the count could not be
 *  read, and a paid checkout must stop on it: nothing is charged for a place nobody can confirm. */
export async function placeOnTier(input: {
  spaceId: string
  tierId: string
  capacity: number | null | undefined
  memberId?: string | null
}): Promise<'open' | 'full' | 'unknown'> {
  if (input.capacity == null) return 'open'
  const taken = await takenPlaces(input.spaceId, input.tierId, input.memberId)
  if (taken === null) return 'unknown'
  if (taken < input.capacity) return 'open'
  // A place already theirs is honoured even if the owner has since lowered the limit.
  return input.memberId && (await holdsPlace(input.spaceId, input.tierId, input.memberId)) ? 'open' : 'full'
}
