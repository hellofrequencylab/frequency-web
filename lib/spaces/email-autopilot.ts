import 'server-only'
import { envFlag } from '@/lib/env/string'
import { listAwaitingApproval, recentLetGo, type AwaitingApprovalEmail } from '@/lib/spaces/drip-approval'
export { loadWaitingOne, type WaitingOne } from '@/lib/spaces/drip-approval'
import { loadAutopilot, type AutopilotPage } from '@/lib/spaces/autopilot-page'
import { listHeldDripEmails, type HeldDripEmail } from '@/lib/spaces/drip-held'

// AUTOPILOT IN THE EMAIL APP (EMAIL-217, canvas S2 / S4). One read for /email/autopilot: the emails waiting for the
// owner's OK, the Autopilot rows with their mode, and how many were let go this week. One read for
// /email/autopilot/<enrollment>: the one email a push or a waiting row opens (S4b Look before sending), or that it
// let go (S4c). Reads only; every answer goes through the existing gated actions (lib/spaces/automation-actions.ts).
//
// authz-delegated: the page resolves the Space through resolveEmailApp (manager or staff previewing) first, and
// every query here is scoped to that Space's id.

export interface AutopilotScreen {
  waiting: AwaitingApprovalEmail[]
  letGo: number
  /** Null when Autopilot is not offered here: the switch is off, or this is the root Space (founder outreach). */
  autopilot: AutopilotPage | null
  /** SPACE_AUTOPILOT_SEND_OWN_ENABLED: Send on its own may be chosen. */
  ownOpen: boolean
  /** EMAIL-228: sequence emails the email check held back, each fixable here (was only on the old Automation page). */
  held: HeldDripEmail[]
}

export async function loadAutopilotScreen(spaceId: string, spaceType: string): Promise<AutopilotScreen> {
  const offered = envFlag('SPACE_AUTOPILOT_ENABLED') && spaceType !== 'root'
  const [waiting, letGo, autopilot, held] = await Promise.all([
    listAwaitingApproval(spaceId),
    recentLetGo(spaceId),
    offered ? loadAutopilot(spaceId).catch(() => null) : Promise.resolve(null),
    listHeldDripEmails(spaceId).catch(() => []),
  ])
  return { waiting, letGo, autopilot, ownOpen: envFlag('SPACE_AUTOPILOT_SEND_OWN_ENABLED'), held }
}
