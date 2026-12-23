import 'server-only'
import { getJourneyCapabilities } from '@/lib/core/load-capabilities'
import type { Capability } from '@/lib/core/capabilities'
import { holdsJourneySeat, isPlanAdopted } from '@/lib/journey-plans'
import type { JourneyEntryFacts } from '@/lib/journeys/entry-gate'
import { closedJourneyIds } from '@/lib/journeys/access-boundaries'
import { TEAM_ONBOARDING_CATEGORY } from '@/lib/team/onboarding/contract'

// THE DOOR'S FACTS, resolved (ADR-1397). The pure rule stays in entry-gate.ts (canEnterJourney); this
// loads the two facts it needs, the viewer's capabilities on the Journey and their enrolment, so the
// learn page and the lesson-complete action feed the gate from ONE place and cannot drift (SCAN-725:
// the action used to skip the door the page enforced).

/** Load what canEnterJourney needs for one viewer on one Journey, in parallel. The capability set
 *  rides along so the learn page's manager controls reuse it instead of a third read.
 *
 *  `enrolled` is the access record AND whatever still holds it open: a membership Journey needs the
 *  membership to be current, a team track needs the Team seat (lib/journeys/access-boundaries.ts).
 *  Both are asked here on every call and never cached, so a cancelled, suspended or ended membership
 *  closes the Course, the player, the check-off and the task actions on the next request.
 *
 *  A TEAM ONBOARDING TRACK is seated by assignment: the Janitor's Save writes a journey_enrollments
 *  row and, on purpose, no access record (lib/team/onboarding/assign-store.ts applySeats). So for
 *  that one category the seat itself is the enrolment, and taking the seat away closes the track.
 *  Pass the plan's `category` to get this; every other Journey still needs its access record,
 *  because a refund or a leave ends that record and can leave a seat behind. */
export async function loadJourneyEntryFacts(
  viewerProfileId: string,
  plan: { id: string; author_id: string | null; category?: string | null },
): Promise<JourneyEntryFacts & { caps: Set<Capability> }> {
  const [caps, adopted, closed, seated] = await Promise.all([
    getJourneyCapabilities(plan.id),
    isPlanAdopted(viewerProfileId, plan.id),
    closedJourneyIds(viewerProfileId, [plan.id]),
    plan.category === TEAM_ONBOARDING_CATEGORY ? holdsJourneySeat(viewerProfileId, plan.id) : false,
  ])
  return { viewerProfileId, authorId: plan.author_id, canManage: caps.has('journey.editSettings'), enrolled: (adopted || seated) && !closed.has(plan.id), caps }
}
