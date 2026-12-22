// The Business of Community offer, in one small module so the pricing page and the course pages read the same line
// without pulling the editor template in. Owner ruling 2026-12-01: $398 on its own, included with a Founding Year
// paid by January 31 (owner card 2026-12-22 moved the live run to February 4 and the deadline to January 31; it was
// December 31 and January 7). Owner 2026-12-02: sold through a Stripe Payment Link on the Frequency account (the house Space
// has no payout account yet); the 15-minute call stays beside it for people who want to talk first. Owner card
// 2026-12-08: the sale moved onto the page as a Journey product on Daniel's Space (BOC_PRODUCT_ID).

export const BOC_PRICE = '$398'

/** Seats in a Run (owner card 2026-12-11, "Refund thru Jan 14 + 12 seats"). The checkout enforces the cap through
 *  journey_plans.enroll_cap (lib/journeys/paid.ts), which counts every open enrolment, the guides' included, so the
 *  plan's enroll_cap is set to BOC_SEATS + 2 for the two teachers' seats (Daniel and Emily, owner 2026-12-15). */
export const BOC_SEATS = 12

/** The refund promise for the January Run (owner card 2026-12-11): full refund through the end of Week 2, the same rule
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

/** The end of January 31 in Pacific (08:00 UTC on February 1). Until then a Founding Year includes the LIVE February run
 *  (owner card 2026-12-22, "Shift 4 weeks": one deadline, the day the Founding Year stops selling). */
const BOC_BONUS_ENDS_MS = Date.parse('2027-02-01T08:00:00Z')

/** The end of January 31 in Pacific (08:00 UTC on February 1), the day the Founding Year stops selling. The recordings
 *  stage (owner card 2026-12-11, "Founding Year, two stages") is empty since the live run moved to February 4: the live
 *  stage now runs to the same day. Kept so a later run can open a recordings window again. */
const BOC_JANUARY_ENDS_MS = Date.parse('2027-02-01T08:00:00Z')

/** Which course bonus a Founding Year paid now carries: the live February run through January 31, the recordings and a
 *  seat in the next live run through January 31, then none. PURE. Call it at render time. */
type BocBonusStage = 'live' | 'recordings' | null
export function bocBonusStage(nowMs: number = Date.now()): BocBonusStage {
  if (nowMs < BOC_BONUS_ENDS_MS) return 'live'
  if (nowMs < BOC_JANUARY_ENDS_MS) return 'recordings'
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
  if (stage === 'live') return `The Business of Community (${BOC_PRICE}), live from February 4, paid by January 31`
  if (stage === 'recordings') return `The Business of Community (${BOC_PRICE}): the recordings and a seat in the next live run`
  return null
}

/** The price sentence. It names the Founding Year and Collective inclusion (owner card 2026-12-16; monthly Business
 *  pays the course price) only while a bonus is live, so a page rendered after it
 *  stops promising it. Call it at render time, never into a module-level constant. */
export function bocPriceLine(nowMs: number = Date.now()): string {
  const stage = bocBonusStage(nowMs)
  if (stage === 'live') return `${BOC_PRICE}, or included with a Founding Year or a Collective plan paid by January 31.`
  if (stage === 'recordings') return `${BOC_PRICE}, or the recordings and a seat in the next live run with a Founding Year or a Collective plan paid by January 31.`
  return `${BOC_PRICE}.`
}
