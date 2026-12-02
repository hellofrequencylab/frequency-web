import 'server-only'

// THE BETA FOUNDER GRANT (ADR-875) — anybody who subscribes BEFORE memberships start becomes a
// founder, automatically, at the reconciliation point.
//
// The founder's ask: "inspire people to pay before the first to help us build the dream and get a
// founder's badge on their profile." The badge machinery already exists on both sides (ADR-873):
// `founding_members` + `profiles.is_founding_member` render the member Founder chip and the Founding
// Business chip. What was missing was the hook that fires when somebody actually buys.
//
// WHY AT RECONCILIATION, NOT AT THE SUCCESS PAGE. The client success page is a redirect a browser may
// never follow: a member who closes the tab, pays on a phone that goes to sleep, or completes a
// subscription Stripe activates asynchronously would silently miss their badge. The webhook is the
// truth. This mirrors the placement discipline lib/billing/founders.ts (retired) already set for the Founders
// Round one-time grant: ONE grant function, reached from the signature-verified webhook, idempotent
// enough that a Stripe retry or a duplicate event is a harmless no-op.
//
// THE CUTOFF IS THE SUBSCRIPTION'S OWN CREATION INSTANT, not the event's. A renewal in October fires
// another `customer.subscription.updated`, and reading the EVENT time there would decide "after the
// cutoff" for a founder who subscribed in August and re-run the boundary test on every renewal for
// the rest of their life. `subscription.created` is fixed the moment they bought, so the answer is
// the same on the first event and the thousandth: replay-safe by construction.
//
// FAIL-QUIET: a founding grant is a badge, not a payment. It must NEVER throw into the webhook — a
// failed badge write must not make Stripe retry (or worse, bounce) a settled subscription. Every
// failure returns a reason and is logged.

import { grantFoundingStatus, type FoundingKind } from '@/lib/founding/status'
import { isError } from '@/lib/action-result'
import { FOUNDING_CUTOFF_MS } from '@/lib/founding/lifecycle'

// THE CUTOFF IS THE BETA END DATE (LIVE-2740), not the operator's `pricing_settings.beta_grace`. The
// grace row is a FEATURE window an operator moves to open or close gates; reading the founding cutoff
// from it meant a gate tweak (or a cleared row) silently moved, or closed, who becomes a Founder.
// FOUNDING_CUTOFF_MS is derived from BETA_ENDS_ON (January 31, 2027), midnight Pacific at its end,
// the same instant the Founding Year and the Collective Founding rate close on.

/** Why a grant did or did not happen. Returned rather than thrown, so the webhook never fails on it. */
type BetaFoundingReason =
  | 'granted'
  | 'after_cutoff'
  | 'no_subject'
  | 'error'

interface BetaFoundingResult {
  granted: boolean
  reason: BetaFoundingReason
}

/**
 * Did a purchase that completed at `atMs` earn founding status? PURE.
 *
 * TRUE only strictly BEFORE the cutoff instant: with FOUNDING_CUTOFF_MS a purchase at 11:59 PM Pacific
 * on January 31, 2027 earns it, and one at 2027-02-01T08:00:00.000Z is already past it.
 *
 * With no usable cutoff this is false. Note the fail-safe direction is the OPPOSITE of the grace gate's:
 * `betaGraceActive` fails toward GRANTING features (never lock a member out), while this fails toward NOT
 * granting a permanent badge and a grandfathered rate on the strength of an unreadable date. Withholding a badge is recoverable by a
 * one-line operator grant; a wrongly-granted lifetime rate is not.
 */
export function earnsBetaFounding(atMs: number, graceEndsAtMs: number | null): boolean {
  if (graceEndsAtMs === null || !Number.isFinite(graceEndsAtMs)) return false
  if (!Number.isFinite(atMs)) return false
  return atMs < graceEndsAtMs
}

/**
 * Grant founding status for a purchase, if it landed before the beta ends (FOUNDING_CUTOFF_MS).
 *
 *   • kind 'member'   → the member Founder chip (grantFoundingStatus also sets
 *                       profiles.is_founding_member, which is what the profile badge reads).
 *   • kind 'business' → the Founding Business chip on the Space (ADR-873).
 *
 * IDEMPOTENT: grantFoundingStatus no-ops on an already-active row, so the `.created` and `.updated`
 * events for the same subscription, a Stripe retry, and every future renewal all land on the same
 * state. `lockedRateCents` records what they actually paid on a NEW row (an existing row's locked
 * rate is never overwritten), so the grandfather promise is stored on the founder's own record.
 *
 * NEVER THROWS. Returns why nothing happened instead.
 */
export async function grantBetaFounding(input: {
  kind: FoundingKind
  profileId?: string | null
  spaceId?: string | null
  /** When the purchase completed, ms epoch. Use the SUBSCRIPTION's creation instant (see above). */
  atMs: number
  /** The amount actually charged, in cents, when the caller knows it. Locked onto a new row. */
  lockedRateCents?: number | null
}): Promise<BetaFoundingResult> {
  const profileId = input.profileId ?? null
  const spaceId = input.spaceId ?? null
  if (!profileId && !spaceId) return { granted: false, reason: 'no_subject' }
  try {
    if (!earnsBetaFounding(input.atMs, FOUNDING_CUTOFF_MS)) return { granted: false, reason: 'after_cutoff' }
    const result = await grantFoundingStatus({
      profileId,
      spaceId,
      kind: input.kind,
      lockedRateCents: input.lockedRateCents ?? null,
    })
    if (isError(result)) return { granted: false, reason: 'error' }
    return { granted: true, reason: 'granted' }
  } catch (err) {
    console.error('[beta-founding] grant failed:', err)
    return { granted: false, reason: 'error' }
  }
}
