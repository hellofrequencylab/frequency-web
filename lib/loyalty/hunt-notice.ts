// Tells the people who run a Space that another Space asked it onto a Regulars hunt (LIVE-4802), on the notification
// router, so their own switches and the outbox retry apply. Best effort: a notice never fails the invite.

import { routeNotification } from '@/lib/notifications/router'
import { listSpaceCollaborationApprovers } from '@/lib/spaces/collaborations'

interface HuntInviteNotice {
  actorId: string
  huntId: string
  huntTitle: string
  hostName: string
  invitedSpace: { id: string; slug: string; name: string }
}

export async function notifyHuntInvite({ actorId, huntId, huntTitle, hostName, invitedSpace }: HuntInviteNotice): Promise<void> {
  try {
    const recipients = (await listSpaceCollaborationApprovers(invitedSpace.id)).filter((id) => id !== actorId)
    for (const profileId of recipients) {
      await routeNotification(
        'hunt.invite',
        { profileId, subject: { subjectType: 'space', subjectId: invitedSpace.id } },
        {
          spaceId: invitedSpace.id,
          title: `${hostName} invited you to a hunt`,
          body: `${hostName} asked ${invitedSpace.name} to be a stop on "${huntTitle}". Say yes or no from your Check-in panel.`,
          url: `/spaces/${invitedSpace.slug}/settings/offerings?tab=checkin`,
          tag: `hunt-invite:${huntId}`,
        },
      )
    }
  } catch (err) {
    console.error('[hunt-notice] could not tell a Space about a hunt invite', { huntId, message: err instanceof Error ? err.message : String(err) })
  }
}
