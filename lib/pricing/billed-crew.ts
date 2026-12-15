// WHO PAYS FOR CREW, AND WHETHER A CREW SPACE GETS ITS TOOLS (LIVE-2901, R8, owner rulings 2026-12-02).
//
// Two PURE answers every money and Space-tools path shares, so no two of them can disagree:
//
//   1. isBilledCrew: the person pays Frequency for Crew. That is the billed column
//      (`profiles.membership_tier`, narrowed through billedTier) reading `crew` AND a Stripe payment
//      status that is still paying (`active`, or `past_due` while the card retries). The status is
//      written only by the two paid paths: apply_membership_event_atomic (the Stripe webhook) and
//      confirmCheckout (the return page of a paid Crew checkout). A Crew written any other way (the first-account comp in
//      lib/auth/first-account.ts, an operator's hand edit, the beta's BETA_GRANTED_TIER, which never
//      touches the column at all) carries no paying status, so it never counts. A Crew granted by a
//      paid community membership (entitlement_grants) is access, not a subscription, and never
//      reaches this column either.
//
//   2. crewSpaceToolsOn: the CREW_SPACE_TOOLS rollout switch (envFlag, off by default). While it is
//      off, a billed Crew owner's Space reads exactly as it does today, and the sync writes nothing.
//
// No Supabase, no Next: a row in, a boolean out.

import { billedTier, isPaid } from '@/lib/core/entitlement'
import { envFlag } from '@/lib/env/string'

/** The rollout switch for Crew Space tools (R8). Activation gate: docs/RUNBOOKS.md. */
export const CREW_SPACE_TOOLS_FLAG = 'CREW_SPACE_TOOLS' as const

/** Is the Crew Space tools switch on? Read at call time, so a test can flip it. PURE. */
export function crewSpaceToolsOn(): boolean {
  return envFlag(CREW_SPACE_TOOLS_FLAG)
}

/** The switch for "a new Space needs Crew after the beta" (LIVE-2902). Owner ruling 2026-12-14 ("Support only,
 *  Spaces stay free"): Crew is a way to back the work, never the price of opening a Space, so this rule has its own
 *  switch, off by default, and no longer rides CREW_SPACE_TOOLS. Activation gate: docs/RUNBOOKS.md. */
export const NEW_SPACE_NEEDS_CREW_FLAG = 'NEW_SPACE_NEEDS_CREW' as const

/** Is the new-Space Crew rule switched on? Off unless the owner reverses the 2026-12-14 ruling. PURE. */
export function newSpaceCrewRuleOn(): boolean {
  return envFlag(NEW_SPACE_NEEDS_CREW_FLAG)
}

/** The reserved `spaces.entitlements` key the Crew Space tools live under. Declared here, in this
 *  dependency-free module, so the sync and the operator backfill never pull the Space read path (and its
 *  server-only imports) in; lib/spaces/entitlements.ts re-exports it as CREW_NAMESPACE. */
export const CREW_SPACE_NAMESPACE = 'crew' as const

/** The profile columns the billed-Crew read needs. Select exactly these. */
export const BILLED_CREW_COLUMNS =
  'id, membership_tier, membership_payment_status, last_stripe_event_at, household_bundle_id' as const

/** The paying statuses. `canceled` is not paying. */
const PAYING_STATUSES: ReadonlySet<string> = new Set(['active', 'past_due'])

export interface BilledCrewRow {
  id?: string | null
  membership_tier: string | null
  membership_payment_status: string | null
  /** The created time of the last applied member billing event (apply_membership_event_atomic). */
  last_stripe_event_at?: string | null
  /** The Household / Circle bundle this profile sits in, keyed by the bundle OWNER's id. */
  household_bundle_id?: string | null
}

/** Does this profile row pay Frequency for Crew? The billed rung reads `crew` AND one of:
 *   * the payment status is still paying (`active`, or `past_due` while the card retries);
 *   * the status is unwritten (NULL means "active, not yet written", the column contract in
 *     20260727000000 and lib/pricing/dunning.ts) but a Stripe member event was applied
 *     (last_stripe_event_at). A comp or a hand edit has no Stripe event, so it still reads false;
 *   * the profile OWNS a live Household / Circle bundle (household_bundle_id is its own id). The bundle
 *     RPC seats the payer by writing the tier only, never the status. Only the OWNER counts: a seat is
 *     covered by somebody else's payment, not their own.
 *  FAIL-CLOSED: a missing row, a comp without a status, or a canceled status all read false. PURE. */
export function isBilledCrew(row: BilledCrewRow | null | undefined): boolean {
  if (!row) return false
  if (!isPaid(billedTier(row.membership_tier))) return false
  // The bundle owner first: their own status may be a canceled personal subscription from before.
  if (row.id && row.household_bundle_id === row.id) return true
  const status = row.membership_payment_status
  if (status != null && status !== '') return PAYING_STATUSES.has(status)
  return !!row.last_stripe_event_at
}
