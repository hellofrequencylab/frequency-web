import 'server-only'
import { isBlockedBetween } from '@/lib/blocking'
import { log } from '@/lib/log'
import { routeNotification } from '@/lib/notifications/router'
import { enqueue } from '@/lib/queue/outbox'
import { loadInviteForNotice } from './partner-store'

/**
 * Tells the named steward that a Trail invited their Space (LIVE-4612), through the notification
 * router, so their own switches, a mute on that Space and suppression decide. Never across a block.
 *
 * True only when a notice was really queued: the organiser's screen says "sent" on nothing less, and
 * otherwise offers the link to pass on. It never says why, because the reason is the steward's own.
 *
 * authz-delegated: only `invitePartnerAction` calls this, after its gated invite was saved.
 */
export async function sendPartnerInviteNotice(input: { huntId: string; spaceSlug: string; actorId: string; now: string }): Promise<boolean> {
  try {
    const invite = await loadInviteForNotice(input.huntId, input.spaceSlug)
    if (!invite || invite.stewardId === input.actorId) return false
    if (await isBlockedBetween(input.actorId, invite.stewardId)) return false
    const body = `invited ${invite.spaceName} to host a stop on ${invite.huntTitle}. Accept or decline.`
    // One notice an hour for one invite, however often the form is sent. The hour is in the key so a
    // later invite, after a no, rings again.
    const dedupe = `hunt_partner_invite:${input.huntId}:${invite.spaceId}:${invite.stewardId}:${input.now.slice(0, 13)}`
    const routed = await routeNotification(
      'space.notice',
      { profileId: invite.stewardId, subject: { subjectType: 'space', subjectId: invite.spaceId } },
      {
        type: 'partner_invite', actorId: input.actorId, who: invite.organiserName, title: 'New partner invite', body,
        url: `/hunts/partners/${input.huntId}/${invite.spaceId}`, tag: `hunt_partner_invite:${input.huntId}:${invite.spaceId}`,
        referenceType: 'hunt_partner', referenceId: input.huntId,
      },
      {},
      { enqueueJob: async (kind, payload) => void (await enqueue(kind, payload, { dedupeKey: `${dedupe}:${kind}` })) },
    )
    return routed.enqueuedCount > 0
  } catch (error) {
    log.warn('hunts.partner_invite.notice_failed', { hunt_id: input.huntId, error: error instanceof Error ? error.message : String(error) })
    return false
  }
}
