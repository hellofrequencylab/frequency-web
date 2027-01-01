// The course is sold separately or included with a qualifying plan.
import { LAUNCH_AT } from '@/lib/core/launch-dates'

export const BOC_PRICE = '$398'

/** Seats in a Run (owner card 2026-12-11, "Refund thru Jan 14 + 12 seats"). The checkout enforces the cap through
 *  journey_plans.enroll_cap (lib/journeys/paid.ts), which counts every open enrolment, the guides' included, so the
 *  plan's enroll_cap is set to BOC_SEATS + 2 for the two teachers' seats (Daniel and Emily, owner 2026-12-15). */
export const BOC_SEATS = 12

/** The refund promise for the February Run (owner card 2026-12-11): full refund through the end of Week 2, the same rule
 *  Maven uses for courses of four weeks or more. Refunds are issued by hand from Stripe. Update with each new Run. */
export const BOC_REFUND_LINE = 'Full refund through February 11, the end of Week 2.'

/** The live Stripe Payment Link for the course ($398, product "The Business of Community 101"). Its metadata carries
 *  partner_split=1 from the retired interim split (LIVE-2667); since LIVE-3159 (2026-12-08) nothing reads it on a sale. */
export const BOC_PAYMENT_LINK = 'https://buy.stripe.com/5kQeVfe9s3Vm3o7gD98so00'

/** The course's Journey product, sold on the page (owner card 2026-12-08, LIVE-3253): commerce_products row on Daniel's
 *  Space (danieltyack), $398, product_kind 'journey', linked to the-business-of-community-101 so a sale enrols the buyer.
 *  Its being active also closes the Journey's free door (JRN-002). Set it to null to fall back to the Payment Link. */
export const BOC_PRODUCT_ID: string | null = '53f4649d-9a21-4061-94ab-77e6415a71ba'

/** The Journey behind the course. Its Week 1 page and its preview email sell by call, not by a free seat. */
export const BOC_JOURNEY_SLUG = 'the-business-of-community-101'

// Midnight Pacific before the first Thursday session (PST), then launch day (PDT).
const BOC_LIVE_ENDS_MS = Date.parse('2027-02-04T08:00:00Z')
const BOC_BONUS_ENDS_MS = Date.parse(LAUNCH_AT)

type BocBonusStage = 'live' | 'recordings' | null
export function bocBonusStage(nowMs: number = Date.now()): BocBonusStage {
  if (nowMs < BOC_LIVE_ENDS_MS) return 'live'
  if (nowMs < BOC_BONUS_ENDS_MS) return 'recordings'
  return null
}

/** True while a Founding Year paid now comes with the course in any form (live run or recordings), so the Founding
 *  Year recorder still gives the buyer a course seat. */
export function bocBonusLive(nowMs: number = Date.now()): boolean {
  return bocBonusStage(nowMs) !== null
}

/** What a Founding Year paid now includes, in a few words, or null once nothing is. */
export function bocBonusLabel(nowMs: number = Date.now()): string | null {
  const stage = bocBonusStage(nowMs)
  if (stage === 'live') return `The Business of Community (${BOC_PRICE}), live from February 4, paid before February 4`
  if (stage === 'recordings') return `The Business of Community (${BOC_PRICE}): the recordings and a seat in the next live run when paid by March 31`
  return null
}

/** The price sentence. It names the Founding Year and Collective inclusion (owner card 2026-12-16; monthly Business
 *  pays the course price) only while a bonus is live, so a page rendered after it
 *  stops promising it. Call it at render time, never into a module-level constant. */
export function bocPriceLine(nowMs: number = Date.now()): string {
  const stage = bocBonusStage(nowMs)
  if (stage === 'live') return `${BOC_PRICE}, or included with a Founding Year or a Collective plan paid by February 3 Pacific.`
  if (stage === 'recordings') return `${BOC_PRICE}, or get the recordings and a seat in the next live run with a Founding Year or a Collective plan paid by March 31.`
  return `${BOC_PRICE}.`
}
