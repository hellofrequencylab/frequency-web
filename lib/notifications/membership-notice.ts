/**
 * Tells a member that somebody at a Space changed their membership, on the notification router, so their own switches
 * and the outbox retry apply. Best-effort: a notice never fails the change that raised it. It never tells someone about
 * a change they made themselves.
 */
import { routeNotification } from '@/lib/notifications/router'

export type MembershipChange = 'place_open' | 'ended' | 'waitlist_removed'

interface MembershipNotice {
  recipientId: string
  /** Who made the change. */
  actorId: string | null
  spaceId: string
  spaceSlug: string
  spaceName: string
  tierName: string
  /** The membership was being paid for, and those payments have stopped. */
  paid?: boolean
}

const COPY: Record<MembershipChange, (n: MembershipNotice) => { title: string; body: string; url: string }> = {
  place_open: (n) => ({
    title: `A place is open at ${n.spaceName}`,
    body: `A place in ${n.tierName} at ${n.spaceName} is open and held for you. Pay to become a member.`,
    url: `/spaces/${n.spaceSlug}/memberships`,
  }),
  ended: (n) => ({
    title: `Your membership at ${n.spaceName} has ended`,
    body: `${n.spaceName} ended your ${n.tierName} membership.${n.paid ? ' You will not be charged again.' : ''} Contact them if you have a question.`,
    url: `/spaces/${n.spaceSlug}`,
  }),
  waitlist_removed: (n) => ({
    title: `You are off the waitlist at ${n.spaceName}`,
    body: `${n.spaceName} took you off the waitlist for ${n.tierName}. Contact them if you have a question.`,
    url: `/spaces/${n.spaceSlug}`,
  }),
}

export async function notifyMembershipChange(change: MembershipChange, notice: MembershipNotice): Promise<void> {
  if (!notice.recipientId || notice.recipientId === notice.actorId) return
  try {
    await routeNotification(
      'space.membership',
      { profileId: notice.recipientId },
      { type: `membership_${change}`, spaceId: notice.spaceId, tag: `membership:${notice.spaceId}`, ...COPY[change](notice) },
    )
  } catch (err) {
    console.error('[membership-notice] could not tell a member about their membership', change, err)
  }
}
