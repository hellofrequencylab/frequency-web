// Server-side JOURNEY publish gate — the IO half of the ADR-838 access seam.
//
// Composes resolveJourneyAccess (lib/journeys/journey-access.ts, THE one tier authority) with the
// reads it needs: the Journey's OWNER (the Space it is stamped to, else its author), the owner's
// tier/plan, and the owner's current PUBLISHED-Journey count. Called from the single publish
// chokepoint (setJourneyVisibility) so the allotment holds for every publish path (Space or
// personal) through ONE seam — the chokepoint consults the resolver via this gate, never a second
// tier ladder.
//
// Server-only (admin client = service_role). Fully typed reads (journey_plans.space_id/author_id/
// visibility are in the generated types; the ADR-246 untyped casts this file carried are retired).

import { spaceAllowanceVerdict } from '@/lib/pricing/space-allowance'
import { createAdminClient } from '@/lib/supabase/admin'
import { getSpaceById, loadRootSpaceId } from '@/lib/spaces/store'
import { asSpacePlan } from '@/lib/pricing/plans'
import { isPaid, type EntitlementTier } from '@/lib/core/access-matrix'
import { resolveJourneyAccess } from './journey-access'
import {
  canListJourneyInLibrary,
  isPublishedVisibility,
  FREE_PUBLISHED_JOURNEY_LIMIT,
  FREE_JOURNEY_CAP_MESSAGE,
  JOURNEY_PUBLISH_CAP_MESSAGE,
  LIBRARY_LISTING_PAID_MESSAGE,
  type JourneyVisibility,
} from './publish-limits'

type OwnerRow = { space_id: string | null; author_id: string | null; visibility: string | null }

/** The author's membership tier (for a personal / root-space Journey), defaulting to 'free'. */
async function authorMembershipTier(authorId: string | null): Promise<EntitlementTier> {
  if (!authorId) return 'free'
  try {
    const { data } = await createAdminClient()
      .from('profiles')
      .select('membership_tier')
      .eq('id', authorId)
      .maybeSingle()
    return (data?.membership_tier ?? 'free') as EntitlementTier
  } catch {
    return 'free'
  }
}

/** Count the owner's OTHER already-PUBLISHED Journeys (visibility unlisted|public), excluding the one
 *  being published. Space-owned counts by space_id; personal counts by author_id. Fail-safe to 0. */
async function countPublishedForOwner(
  spaceScoped: boolean,
  spaceId: string | null,
  authorId: string | null,
  excludeId: string,
): Promise<number> {
  try {
    const base = createAdminClient()
      .from('journey_plans')
      .select('id', { count: 'exact', head: true })
      .in('visibility', ['unlisted', 'public'])
      .neq('id', excludeId)
    if (spaceScoped && spaceId) {
      const { count } = await base.eq('space_id', spaceId)
      return count ?? 0
    }
    if (authorId) {
      const { count } = await base.eq('author_id', authorId)
      return count ?? 0
    }
    return 0
  } catch {
    return 0
  }
}

interface PublishCheck {
  ok: boolean
  /** The upsell message to surface when blocked (CONTENT-VOICE, no em dashes). */
  message?: string
}

/** What the plan says about publishing one Journey, before anything is counted.
 *  `open`: nothing to count (a draft target, the grace window, an unlimited plan, a Journey that is
 *  already live). `refused`: the plan says no whatever the count is. `counted`: publishing takes one
 *  place of `cap`, in the Space's allotment (`spaceId` set) or the author's (`spaceId` null). */
type JourneyPublishRule =
  | { kind: 'open' }
  | { kind: 'refused'; message: string }
  | { kind: 'counted'; cap: number; spaceId: string | null; authorId: string | null; message: string }

/**
 * May `planId` be published at `target` visibility under the tier allotments (ADR-838)? The rule
 * below, then the owner's other published Journeys counted against its cap.
 *
 * This COUNTS AND ANSWERS; it does not write, so two requests can both be told yes. It is the early,
 * friendly answer and the fallback. The answer that holds under a race is the locked
 * count-and-write, takeJourneyPublishSlot in lib/journeys/capacity.ts.
 */
export async function checkJourneyPublish(planId: string, target: JourneyVisibility): Promise<PublishCheck> {
  // The beta grace short-circuit, before any read. The rule below asks it too, for its other caller.
  const { featureGatesLive } = await import('@/lib/pricing/settings')
  if (!(await featureGatesLive())) return { ok: true }
  const rule = await resolveJourneyPublishRule(planId, target)
  if (rule.kind === 'open') return { ok: true }
  if (rule.kind === 'refused') return { ok: false, message: rule.message }
  const currentPublishedCount = await countPublishedForOwner(!!rule.spaceId, rule.spaceId, rule.authorId, planId)
  if (Math.max(0, currentPublishedCount) >= rule.cap) return { ok: false, message: rule.message }
  return { ok: true }
}

/**
 * The publish RULE for `planId` at `target`, with the owner and the cap resolved and nothing counted
 * yet. Shared by the count-then-answer check below and by the locked count-and-write
 * (lib/journeys/capacity.ts), so both read one ladder.
 *  - Going to a draft (`private`) is always allowed.
 *  - `public` (library listing) requires a PAID owner (the live lever, unchanged).
 *  - A private -> published transition consumes a publish slot against the OWNER's allotment
 *    (resolveJourneyAccess.publishCap — free 1, Crew a higher placeholder cap, paid Space
 *    unlimited; all read from PLACEHOLDER_METER_LIMITS). Re-publishing an already-published
 *    Journey never re-trips the cap.
 * Self-contained: resolves the owner + tier signal from the DB. Fail-open on an unresolved row (the
 * action's own authz still gates the write).
 */
export async function resolveJourneyPublishRule(planId: string, target: JourneyVisibility): Promise<JourneyPublishRule> {
  if (!isPublishedVisibility(target)) return { kind: 'open' }

  // 🔴 HONOUR THE BETA GRACE WINDOW, like every other gate in the product (ADR-874).
  //
  // This was the ONE limit that bit during the beta. Every `featureAllowed` gate and every
  // `withinAllowance` meter short-circuits to granted while featureGatesLive() is false; this file
  // did not, so a free Member was capped at one published Journey right now while nothing else was
  // capped at anything. Worse, it compounded with BETA_OPEN_ACCESS: that flag makes resolveCaller
  // report 'crew', so the Studio told a member they were Crew and then the publish button refused
  // them on the free allowance. There is no reading of that a member could make sense of.
  //
  // Placed before the row read so the grace path costs nothing, and read fail-safe: featureGatesLive()
  // already returns false (= grant) on any error, so a settings hiccup keeps publishing open rather
  // than locking someone out of their own work.
  const { featureGatesLive } = await import('@/lib/pricing/settings')
  if (!(await featureGatesLive())) return { kind: 'open' }

  let row: OwnerRow | null = null
  try {
    const { data } = await createAdminClient()
      .from('journey_plans')
      .select('space_id, author_id, visibility')
      .eq('id', planId)
      .maybeSingle()
    row = data ?? null
  } catch {
    row = null
  }
  if (!row) return { kind: 'open' }

  // Resolve the OWNER context: a Space-owned Journey (space_id set, not the root space) reads the
  // Space plan; a personal Journey reads the author's membership tier. The resolver is asked AS the
  // owner (the allotment is the owner's, whoever the acting editor is — the caller's own edit
  // authz already ran at the chokepoint).
  const root = await loadRootSpaceId()
  const spaceScoped = !!row.space_id && row.space_id !== root
  // The resolver only needs a non-null identity marker for the owner context; a Journey with no
  // author still resolves through its Space (or the free personal floor).
  const ownerId = row.author_id ?? planId
  let paid: boolean
  let access
  if (spaceScoped) {
    const space = await getSpaceById(row.space_id!)
    const plan = asSpacePlan(space?.plan)
    paid = plan !== 'free'
    access = resolveJourneyAccess(
      { profileId: ownerId, space: { plan, canEdit: true } },
      { planId, authorId: row.author_id, spaceId: row.space_id },
    )
  } else {
    const tier = await authorMembershipTier(row.author_id)
    paid = isPaid(tier)
    access = resolveJourneyAccess(
      { profileId: ownerId, tier, realTier: tier },
      { planId, authorId: row.author_id, spaceId: null },
    )
  }

  // Library listing (public) is the paid lever, regardless of the count (unchanged behavior).
  if (target === 'public' && !canListJourneyInLibrary({ paid })) {
    return { kind: 'refused', message: LIBRARY_LISTING_PAID_MESSAGE }
  }
  // Already published (unlisted/public) -> already counted; changing among published states is free.
  if (isPublishedVisibility(row.visibility)) return { kind: 'open' }
  if (access.publishCap == null) return { kind: 'open' }
  const cap = spaceScoped ? await withPurchasedPublishCap(row.space_id!, access.publishCap) : access.publishCap
  return {
    kind: 'counted',
    cap,
    spaceId: spaceScoped ? row.space_id : null,
    authorId: row.author_id,
    message: cap <= FREE_PUBLISHED_JOURNEY_LIMIT ? FREE_JOURNEY_CAP_MESSAGE : JOURNEY_PUBLISH_CAP_MESSAGE,
  }
}

/** The higher of the plan's publish cap and an allowance the Space bought (the meter seam reads the
 *  purchased-allowance ledger). It only ever lifts: an unenforced or failed answer keeps the plan's number. */
async function withPurchasedPublishCap(spaceId: string, planCap: number): Promise<number> {
  try {
    const seam = await spaceAllowanceVerdict(spaceId, 'space_journey_publish', 0)
    return seam.enforced && seam.allowance != null && seam.allowance > planCap ? seam.allowance : planCap
  } catch {
    return planCap
  }
}
