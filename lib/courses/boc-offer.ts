// The Business of Community offer, in one small module so the pricing page and the course pages read the same line
// without pulling the editor template in. Owner ruling 2026-12-01: $398 on its own, included with a Founding Year
// paid by December 31. Owner 2026-12-02: sold through a Stripe Payment Link on the Frequency account (the house Space
// has no payout account yet); the 15-minute call stays beside it for people who want to talk first. Owner card
// 2026-12-08: the sale moved onto the page as a Journey product on Daniel's Space (BOC_PRODUCT_ID).

export const BOC_PRICE = '$398'

/** The live Stripe Payment Link for the course ($398, product "The Business of Community 101"). Its metadata carries
 *  partner_split=1 from the retired interim split (LIVE-2667); since LIVE-3159 (2026-12-08) nothing reads it on a sale. */
export const BOC_PAYMENT_LINK = 'https://buy.stripe.com/5kQeVfe9s3Vm3o7gD98so00'

/** The course's Journey product, sold on the page (owner card 2026-12-08, LIVE-3253): commerce_products row on Daniel's
 *  Space (danieltyack), $398, product_kind 'journey', linked to the-business-of-community-101 so a sale enrols the buyer.
 *  Its being active also closes the Journey's free door (JRN-002). Set it to null to fall back to the Payment Link. */
export const BOC_PRODUCT_ID: string | null = '53f4649d-9a21-4061-94ab-77e6415a71ba'

/** The Journey behind the course. Its Week 1 page and its preview email sell by call, not by a free seat. */
export const BOC_JOURNEY_SLUG = 'the-business-of-community-101'

/** The end of December 31 in Pacific (08:00 UTC on January 1). After it the Founding Year no longer includes the course. */
const BOC_BONUS_ENDS_MS = Date.parse('2027-01-01T08:00:00Z')

/** True while a Founding Year still comes with the course. */
export function bocBonusLive(nowMs: number = Date.now()): boolean {
  return nowMs < BOC_BONUS_ENDS_MS
}

/** The price sentence. It names the Founding Year inclusion only while that bonus is live, so a page rendered
 *  after December 31 stops promising it. Call it at render time, never into a module-level constant. */
export function bocPriceLine(nowMs: number = Date.now()): string {
  return bocBonusLive(nowMs) ? `${BOC_PRICE}, or included with a Founding Year paid by December 31.` : `${BOC_PRICE}.`
}
