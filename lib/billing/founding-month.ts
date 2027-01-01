// FOUNDING BUSINESS, MONTHLY (owner card 2026-12-02, "Founding Business, built with you"; LIVE-2952).
//
// What the owner ruled:
//   - Business is free through March 31, then $49 a month. The monthly price is NOT locked (owner 2026-12-03:
//     "Business is not grandfathered in at $49 unless they pay the full year / founding rate"); paying the
//     Founding Year is what locks the price.
//   - (Superseded 2026-12-11, owner card "Founding Year, two stages") The setup call now rides only the Founding Year.
//   - No finder's fee in year one (the paid year, April 1, 2027 to March 31, 2028).
//   - The $441 Founding Year prepay stays, and both share the same 150 Founder seats.
//   - (owner card 2026-12-02, recommended option) A monthly Founder who cancels before the first $49 is
//     paid gives the seat back. Once they have paid, the seat is theirs for good, like a Founding Year.
//
// HOW STRIPE CARRIES IT. The ordinary Business monthly price, nothing new minted. The checkout collects a
// card and holds the first charge until April 1, 2027 (`trial_end`, the Founding Year's start), so
// Stripe files it `trialing` until then; the reconciler grants Business while it is. The first paid invoice
// on or after April 1 is the proof the seat is kept: until then the founder row is 'reserved' (held, not
// a Founding Business yet, no badge, no fee perk), and on that invoice it becomes 'active' with the same
// `meta.founding_year` record a Founding Year carries, so the fee perk, the badge and the price lock read
// it with no second path.
//
// PURE above the line; the recorders below it never throw (a founder-row write must not bounce a settled
// payment back into a Stripe retry loop).

import { BETA_ENDS_DAY_LABEL } from '@/lib/core/launch-dates'
import { FOUNDING_YEAR, FOUNDING_YEAR_METADATA_KEY, foundingYearOpen } from './founding-year'
import type { BillingInterval } from './pricing-keys'

/** The metadata value (on FOUNDING_YEAR_METADATA_KEY) that marks a monthly Founding Business. */
export const FOUNDING_MONTH_METADATA_VALUE = 'monthly'

/** The monthly Founding Business facts, read by every surface that states the offer. Never restated. */
export const FOUNDING_MONTH = {
  /** The monthly rate the Founder row locks. The same $49 a Founding Year locks. */
  monthlyRateCents: FOUNDING_YEAR.monthlyRateCents.business,
  /** The first charge: midnight Pacific April 1, 2027, the day the paid year starts. */
  firstChargeAt: FOUNDING_YEAR.yearStartsAt,
  firstChargeLabel: FOUNDING_YEAR.yearStartsLabel,
  /** The last free day, as people read it. */
  freeThroughLabel: BETA_ENDS_DAY_LABEL,
} as const

/** Does this checkout sell the monthly Founding Business? Monthly Business, while the Founding offer is
 *  open (it closes when the paid year starts), for a Space with no locked base price. PURE. */
export function foundingMonthApplies(input: {
  plan: string | null | undefined
  interval: BillingInterval
  baseLocked: boolean
  now?: Date
}): boolean {
  if (input.plan !== 'business' || input.interval !== 'month' || input.baseLocked) return false
  return foundingYearOpen(input.now ?? new Date())
}

/** Is this Stripe metadata (a session's or a subscription's) a monthly Founding Business? PURE. */
export function isFoundingMonthMetadata(meta: Record<string, string> | null | undefined): boolean {
  return meta?.[FOUNDING_YEAR_METADATA_KEY] === FOUNDING_MONTH_METADATA_VALUE
}

/** The Stripe `trial_end` (unix seconds) that holds the first charge until April 1, 2027. PURE. */
export function foundingMonthFirstChargeUnix(): number {
  return Math.floor(Date.parse(FOUNDING_MONTH.firstChargeAt) / 1000)
}

/** The plain sentence beside the monthly Business price while it sells. PURE. */
export function foundingMonthNote(): string {
  const rate = FOUNDING_MONTH.monthlyRateCents / 100
  return `Business is free through ${FOUNDING_MONTH.freeThroughLabel}, then $${rate} a month, with no finder's fee through ${FOUNDING_YEAR.yearEndsLabel}. Pay for the Founding Year instead to lock your price and get the setup call.`
}

/** The claim kept on `founding_members.meta.founding_month` until the first $49 is paid. */
export interface FoundingMonthClaim {
  plan: 'business'
  session_id: string | null
  subscription_id: string | null
  claimed_at: string
  /** Set when the claim ended before any payment (the seat went back). */
  released_at?: string
}

/** Does a founder row hold a Founder seat? A paid Founding Year (or a monthly Founder who has paid) always
 *  does; an unpaid monthly claim does until it is released. Returns the seat's order instant, or null. PURE. */
export function founderSeatInstant(meta: unknown): string | null {
  const m = (meta && typeof meta === 'object' ? meta : {}) as Record<string, unknown>
  const fy = (m.founding_year && typeof m.founding_year === 'object' ? m.founding_year : null) as Record<string, unknown> | null
  const fm = (m.founding_month && typeof m.founding_month === 'object' ? m.founding_month : null) as Record<string, unknown> | null
  // A monthly Founder keeps the place they claimed, not the day their first month cleared.
  if (fm && typeof fm.claimed_at === 'string' && (fy || typeof fm.released_at !== 'string')) return fm.claimed_at
  if (fy && typeof fy.paid_at === 'string') return fy.paid_at
  return null
}
