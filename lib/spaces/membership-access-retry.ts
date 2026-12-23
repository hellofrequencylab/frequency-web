// THE RETRY BEHIND lib/spaces/tier-circle.ts. A membership change whose circle or Crew write failed
// queues one of these, because a cancelled membership has no later event that would repair it. The database
// queues one too, with a waitId, when a place opens in a Circle that was full (migration 20270404030200).
import { TerminalQueueError } from '@/lib/queue/terminal-error'

/** Outbox kind: bring one member's circle and Crew access for one tier back in line. */
export const MEMBERSHIP_ACCESS_KIND = 'membership_access_sync'

/**
 * The queued retry. It carries no 'grant' or 'revoke': the membership is read NOW and decides, so a
 * late retry can neither evict a member who rejoined nor let a cancelled one back in. Throws while
 * the access is still wrong, so the outbox backs off and finally dead-letters where staff can see it.
 */
export async function runMembershipAccessSync(payload: Record<string, unknown>): Promise<void> {
  const { spaceId, profileId, tierId } = payload
  if (typeof spaceId !== 'string' || typeof profileId !== 'string' || typeof tierId !== 'string') {
    throw new TerminalQueueError('membership access job is missing its member or tier')
  }
  const { endPlaceWait, grantStillStands, placeWaitStands, syncTierCircleAccess } = await import('./tier-circle')
  const waitId = typeof payload.waitId === 'string' ? payload.waitId : null
  // Already in, by this job's twin or their own join. They may have left since, and must stay out.
  if (waitId && !(await placeWaitStands(waitId))) return
  const base = { spaceId, profileId, tierId }
  const apply = async (action: 'grant' | 'revoke') => {
    const result = await syncTierCircleAccess({ ...base, action }, { queueRetry: false })
    if (result.reason === 'error' || result.crewReason === 'error' || result.waitNotSaved) throw new Error('Membership access is not in line yet')
    // Still full: someone else took the place, and they keep their turn. Anything else ends the wait.
    if (waitId && result.reason !== 'circle_full') await endPlaceWait(waitId)
  }
  const standing = await grantStillStands(base)
  if (standing === 'error') throw new Error('Could not read the membership')
  if (standing === 'active') return apply('grant')
  await apply('revoke')
  // They may have rejoined between the read and the delete; give back what this run just took.
  const after = await grantStillStands(base)
  if (after === 'error') throw new Error('Could not read the membership')
  if (after === 'active') await apply('grant')
}
