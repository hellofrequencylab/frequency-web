import 'server-only'

// WAITING FOR YOUR OK, THE NOTICE (EMAIL-141, design screen S4). After a drip pass, the Space owner gets one push and
// one bell row for the emails that pass just started holding for their OK (lib/spaces/drip-approval.ts). Tapping it
// opens Autopilot in the Email app (EMAIL-217): the one email's Look before sending when the pass held one, else the
// "Waiting for your OK" list. Through the notification router, so the owner's own
// push_lifecycle / inapp_lifecycle switches decide. Best-effort: a lost notice never holds or sends an email.
//
// authz-delegated: the runner passes the Space id of enrollments it claimed; the only recipient is that Space's owner.

import { createAdminClient } from '@/lib/supabase/admin'
import { routeNotification } from '@/lib/notifications/router'
import { log, briefError } from '@/lib/log'
import { approvalBellBody, approvalNoticeCopy, type WaitingEmail } from '@/lib/spaces/approval-notice-copy'

/** Tell each Space's owner about the emails this pass started holding. */
export async function notifyApprovalsWaiting(bySpace: ReadonlyMap<string, readonly WaitingEmail[]>): Promise<void> {
  for (const [spaceId, waiting] of bySpace) {
    try {
      const { data: space } = await createAdminClient()
        .from('spaces')
        .select('name, slug, owner_profile_id')
        .eq('id', spaceId)
        .maybeSingle()
      const owner = space?.owner_profile_id
      const copy = space ? approvalNoticeCopy(String(space.name ?? ''), waiting) : null
      if (!space || !owner || !copy) continue
      await routeNotification('space.approval', { profileId: owner }, {
        spaceId,
        title: copy.title,
        body: copy.body,
        bell: approvalBellBody(waiting),
        url: waiting.length === 1 && waiting[0].enrollmentId
          ? `/spaces/${space.slug}/email/autopilot/${waiting[0].enrollmentId}`
          : `/spaces/${space.slug}/email/autopilot`,
        tag: `space-approval-${spaceId}`,
        enrollmentId: waiting.length === 1 ? (waiting[0].enrollmentId ?? null) : null,
      })
    } catch (err) {
      log.warn('cron.space_drips.approval_notice_failed', { spaceId, error: briefError(err) })
    }
  }
}
