import 'server-only'
import { readJourneyHolds } from '@/lib/journeys/tier-gate'
import { spaceBenefitFor } from '@/lib/spaces/benefit-access'
import { getSpaceById } from '@/lib/spaces/store'
import { teamAccessFor } from '@/lib/spaces/team-access'
import { isTeamTarget } from '@/lib/team/team'
import { TEAM_ONBOARDING_CATEGORY } from '@/lib/team/onboarding/contract'

// WHAT STILL HOLDS A JOURNEY OPEN, ASKED AGAIN ON EVERY VISIT. Server-only.
//
// Enrolment is a row that stays. Two things behind it can end without touching that row:
//
//   1. A MEMBERSHIP. A Journey can be for one Space membership (journey_plans.space_tier_id). The
//      enrol door checked the membership once (lib/journeys/tier-gate.ts) and nothing looked again,
//      so a member who cancelled kept every lesson.
//   2. A TEAM SEAT. A team onboarding track is seated by assignment, and nothing asked whether the
//      person is still on the Team.
//
// `closedJourneyIds` is the one reader the protected reads use: the lesson door's facts
// (lib/journeys/entry-door.ts, which feeds the Course, the player, the check-off and the task
// actions), the Journey page (getJourneyView) and the Library's resume links
// (lib/journeys/progress.ts). It stores nothing and writes nothing. A refusal leaves the access
// record, the seat and every completed lesson as they are, so a member who comes back picks up
// where they stopped.
//
// ── THE TWO BOUNDARIES ───────────────────────────────────────────────────────────────────────────
// `journeyMembershipDecision` and `teamTrackSeatDecision` are the only places a decision is made.
// Both are asked for a NAMED profile, because the Library reader and its crons have no session; the
// profile id always comes from the server's own records (the enrolment being read), never a request.
//
//   · journeyMembershipDecision is spaceBenefitFor (lib/spaces/benefit-access.ts), the profile-id
//     form of mySpaceBenefit: the Space is active and the person holds an active membership of their
//     own in exactly that tier.
//   · teamTrackSeatDecision is teamAccessFor (lib/spaces/team-access.ts), the profile-id form of
//     getCurrentTeamAccess, or a current place on the Team board (see the function).

type MembershipDecision = { allowed: boolean; expiresAt: string | null }
const MEMBERSHIP_DENIED: MembershipDecision = { allowed: false, expiresAt: null }

/**
 * BOUNDARY 1. Does this person hold the named membership right now?
 *
 * The Space is active and the person has an ACTIVE membership of their own in exactly this tier. A
 * waitlist or cancelled row is not one, and a membership that only reaches this Space through its
 * Collective is not one either (a tier belongs to one Space). Memberships carry no paid-through
 * date, so `expiresAt` is always null and the caller must ask again on the next read. Anything
 * unreadable is a refusal.
 */
export async function journeyMembershipDecision(rule: { spaceId: string; tierId: string; profileId: string }): Promise<MembershipDecision> {
  if (!rule.spaceId || !rule.tierId || !rule.profileId) return MEMBERSHIP_DENIED
  try {
    const decision = await spaceBenefitFor(rule.profileId, { spaceId: rule.spaceId, tierId: rule.tierId, expiresAt: null })
    return decision.allowed ? { allowed: true, expiresAt: null } : MEMBERSHIP_DENIED
  } catch {
    return MEMBERSHIP_DENIED
  }
}

/**
 * BOUNDARY 2. Is this person still on the Team that the onboarding track's Space belongs to?
 *
 * The Space must be active. Then EITHER of these keeps the track open:
 *   · a current direct seat in that Space: its owner, or an active space_members row
 *     (teamAccessFor, the rule getCurrentTeamAccess applies to the signed-in person);
 *   · a current place on the Team board: a team tag with no end date (isTeamTarget, the same read
 *     the Team's own actions use). Tracks are assigned from the Team board, and a teammate on the
 *     board does not always hold a seat in the track's Space, so the seat alone would lock real
 *     teammates out of their training.
 * Taking someone off the Team board (removeTeamMember) AND their not holding a seat closes the
 * track. Their enrolment and finished lessons stay, so putting them back reopens it where they
 * stopped. A suspended or archived Space closes it for everyone. Anything unreadable is a refusal.
 */
export async function teamTrackSeatDecision(rule: { spaceId: string; profileId: string }): Promise<{ allowed: boolean }> {
  if (!rule.spaceId || !rule.profileId) return { allowed: false }
  try {
    const space = await getSpaceById(rule.spaceId)
    if (!space || space.id !== rule.spaceId || space.status !== 'active') return { allowed: false }
    if (await teamAccessFor(rule.spaceId, rule.profileId)) return { allowed: true }
    return { allowed: await isTeamTarget(rule.profileId) }
  } catch {
    return { allowed: false }
  }
}

/** The Team seat decision in use. One assignable slot so a test can stand in for it; nothing else
 *  reads or writes it. */
export const teamSeat: { decide: typeof teamTrackSeatDecision } = { decide: teamTrackSeatDecision }

/**
 * Of these Journeys, the ones this person's enrolment no longer opens: a membership Journey whose
 * membership is not current, or a team track whose Team seat is gone. Ask on every protected read.
 *
 * A seat bought with an order is not a membership benefit: the order is its access and a refund is
 * what ends it (revoke_refunded_commerce_journeys), so it is left open here.
 *
 * FAIL-CLOSED: if the Journeys cannot be read, every id asked about is returned as closed.
 */
export async function closedJourneyIds(profileId: string, planIds: readonly string[]): Promise<Set<string>> {
  const ids = [...new Set(planIds)]
  if (!profileId || ids.length === 0) return new Set()
  try {
    const holds = await readJourneyHolds(profileId, ids)
    if (!holds) return new Set(ids)
    const { plans, bought } = holds
    const closed = new Set<string>()

    const gated = plans.filter((p) => !!p.space_tier_id)
    if (gated.length) {
      const asked = new Map<string, Promise<MembershipDecision>>()
      await Promise.all(
        gated.map(async (p) => {
          if (bought.has(p.id)) return
          if (!p.space_id) return void closed.add(p.id)
          const key = `${p.space_id}:${p.space_tier_id}`
          if (!asked.has(key)) asked.set(key, journeyMembershipDecision({ spaceId: p.space_id, tierId: p.space_tier_id as string, profileId }))
          if (!(await asked.get(key))?.allowed) closed.add(p.id)
        }),
      )
    }

    const tracks = plans.filter((p) => p.category === TEAM_ONBOARDING_CATEGORY && !!p.space_id)
    const seats = new Map<string, Promise<{ allowed: boolean }>>()
    await Promise.all(
      tracks.map(async (p) => {
        const spaceId = p.space_id as string
        if (!seats.has(spaceId)) seats.set(spaceId, teamSeat.decide({ spaceId, profileId }))
        if (!(await seats.get(spaceId))?.allowed) closed.add(p.id)
      }),
    )
    return closed
  } catch {
    return new Set(ids)
  }
}
