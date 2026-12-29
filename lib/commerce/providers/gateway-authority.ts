import 'server-only'
import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { readSpaceMembershipFresh } from '@/lib/spaces/membership'

// WHO MAY CONNECT A SPACE'S OWN GATEWAY (LIVE-4983, LIVE-4991). The owner, or an active admin, of the
// Space: canManageMembers, then a fresh seat read for anyone who is not the owner, because staff
// previewing a Space carry full capabilities with no seat and a gateway account is the seller's money.
// Each caller checks its own rollout switch first; this module only answers "who".

export async function gatewayAuthority(slug: string): Promise<{ spaceId: string; profileId: string } | null> {
  const caller = await getCallerProfile()
  if (!caller) return null
  const space = await getVisibleSpaceBySlug(slug, caller.id)
  if (!space) return null
  const caps = await getSpaceCapabilities(space, caller.id, { freshMembership: true })
  if (!caps.canManageMembers) return null
  if (space.ownerProfileId !== caller.id) {
    const seat = await readSpaceMembershipFresh(space.id, caller.id)
    if (seat?.status !== 'active' || seat.role !== 'admin') return null
  }
  return { spaceId: space.id, profileId: caller.id }
}
