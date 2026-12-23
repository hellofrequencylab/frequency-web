// MAY THIS MEMBER ENROL IN A TIER-GATED JOURNEY? (LIVE-427, ADR-1476)
//
// Events already gate tickets on space_membership_tiers (ADR-823,
// spaceMembershipGateError). Journeys only had private | unlisted | public.
// This is the fourth audience: members of one named tier.
//
// PURE comparison lives here so both doors (free enrol and paid checkout)
// cannot disagree. IO is a thin admin-client read (same posture as
// free-enrol-gate: the gate must still read the plan and the membership
// when the viewer is a guest or the wrong tier). Fail-closed on a missing
// plan or a broken membership read: a gated Journey must never open because
// a lookup failed.

import { createAdminClient } from '@/lib/supabase/admin'
import { getSpaceById } from '@/lib/spaces/store'
import { listMembershipTiers } from '@/lib/spaces/memberships'

/** Copy when the viewer holds no membership in the owning Space. */
export function journeyNeedsMembershipMessage(spaceName: string, tierName: string): string {
  return `This Journey is for ${spaceName} members. Join ${tierName} first.`
}

/** Copy when the viewer holds a different tier. */
export function journeyWrongTierMessage(spaceName: string, tierName: string): string {
  return `This Journey is for the ${tierName} membership at ${spaceName}.`
}

const JOURNEY_TIER_UNAVAILABLE_MESSAGE = 'This Journey is not available.'

/** Copy when the Space behind a membership Journey is not active (suspended, archived or gone).
 *  The lesson door refuses these (lib/journeys/access-boundaries.ts), so the enrol gate says so
 *  first instead of offering a Start the door would turn away. Progress is never removed. */
export const JOURNEY_SPACE_CLOSED_MESSAGE = 'This Journey is closed right now. Anything you finished is saved.'

type JourneyTierCheck = { ok: true } | { ok: false; error: string; href: string | null }

/**
 * Does this membership clear a Journey's optional tier gate? PURE.
 * `spaceTierId` null means no gate. A waitlist row is not a membership.
 */
export function journeyTierGateError(
  spaceTierId: string | null,
  membership: { tierId: string; status: string } | null,
  labels: { spaceName: string; tierName: string },
): string | null {
  if (!spaceTierId) return null
  if (!membership || membership.status !== 'active') {
    return journeyNeedsMembershipMessage(labels.spaceName, labels.tierName)
  }
  if (membership.tierId !== spaceTierId) {
    return journeyWrongTierMessage(labels.spaceName, labels.tierName)
  }
  return null
}

/**
 * May `profileId` enrol in `planId` under the optional tier gate?
 *
 * `isOwner` is the author-or-manager escape, matching checkFreeEnrol: they
 * walk their own program without buying the membership. Everyone else meets
 * the tier. Already-enrolled members are not this function's job.
 */
export async function checkJourneyTier(
  planId: string,
  profileId: string | null,
  opts: { isOwner?: boolean } = {},
): Promise<JourneyTierCheck> {
  if (opts.isOwner) return { ok: true }

  const admin = createAdminClient()
  let plan: { space_id: string | null; space_tier_id: string | null } | null = null
  try {
    const { data } = await admin
      .from('journey_plans')
      .select('space_id, space_tier_id')
      .eq('id', planId)
      .maybeSingle()
    plan = (data as { space_id: string | null; space_tier_id: string | null } | null) ?? null
  } catch {
    return { ok: false, error: JOURNEY_TIER_UNAVAILABLE_MESSAGE, href: null }
  }
  if (!plan) return { ok: false, error: JOURNEY_TIER_UNAVAILABLE_MESSAGE, href: null }

  const spaceTierId = plan.space_tier_id ?? null
  if (!spaceTierId) return { ok: true }

  const spaceId = plan.space_id
  if (!spaceId) return { ok: false, error: JOURNEY_TIER_UNAVAILABLE_MESSAGE, href: null }

  const space = await getSpaceById(spaceId)
  // A membership in a Space that is not active opens nothing: same answer as the lesson door's
  // journeyMembershipDecision. No join link, because there is nothing to join while it is closed.
  if (!space || space.status !== 'active') return { ok: false, error: JOURNEY_SPACE_CLOSED_MESSAGE, href: null }
  const spaceName = space?.name?.trim() || 'this Space'
  const href = space?.slug ? `/spaces/${space.slug}` : null

  const tiers = await listMembershipTiers(spaceId)
  const tierName = tiers.find((t) => t.id === spaceTierId)?.name?.trim() || 'that membership'

  if (!profileId) {
    return {
      ok: false,
      error: journeyNeedsMembershipMessage(spaceName, tierName),
      href,
    }
  }

  let membership: { tierId: string; status: string } | null = null
  try {
    const { data } = await admin
      .from('space_memberships')
      .select('tier_id, status')
      .eq('space_id', spaceId)
      .eq('member_profile_id', profileId)
      .eq('status', 'active')
      .maybeSingle()
    const row = data as { tier_id: string; status: string } | null
    membership = row ? { tierId: row.tier_id, status: row.status } : null
  } catch {
    return { ok: false, error: JOURNEY_TIER_UNAVAILABLE_MESSAGE, href }
  }

  const error = journeyTierGateError(spaceTierId, membership, { spaceName, tierName })
  return error ? { ok: false, error, href } : { ok: true }
}

// ── AFTER ENROLMENT: the reads behind the repeat-visit check (lib/journeys/access-boundaries.ts) ──
// Same posture as checkJourneyTier above: the service-role client, because the question is asked
// for a profile id (the Library reader and its crons have no session) and space_memberships and
// journey_plan_adoptions serve only a signed-in person's own rows. Every read is filtered by the
// profile id the caller passes, and nothing here writes.

/** What the repeat-visit check needs to know about one Journey. */
type JourneyHoldPlan = { id: string; space_id: string | null; space_tier_id: string | null; category: string | null }

/** The gate columns of these Journeys, and which of them this person holds through a paid order.
 *  null when the Journeys cannot be read, so the caller can refuse rather than guess. */
export async function readJourneyHolds(profileId: string, planIds: readonly string[]): Promise<{ plans: JourneyHoldPlan[]; bought: Set<string> } | null> {
  const admin = createAdminClient()
  const { data, error } = await admin.from('journey_plans').select('id, space_id, space_tier_id, category').in('id', [...planIds])
  if (error) return null
  const plans = (data ?? []) as JourneyHoldPlan[]
  const gatedIds = plans.filter((p) => !!p.space_tier_id).map((p) => p.id)
  if (gatedIds.length === 0) return { plans, bought: new Set() }
  // A failed read here means no seat counts as bought, which is the closed answer.
  const { data: accessRows } = await admin.from('journey_plan_adoptions').select('plan_id, order_id').eq('profile_id', profileId).in('plan_id', gatedIds)
  const bought = new Set(((accessRows ?? []) as { plan_id: string; order_id: string | null }[]).filter((a) => !!a.order_id).map((a) => a.plan_id))
  return { plans, bought }
}
