// The Business of Community offer, in one small module so the pricing page and the course pages read the same line
// without pulling the editor template in. Owner ruling 2026-12-01: $398 on its own, included with a Founding Year
// paid by December 31, and sold by a 15-minute call until the house Space can take payments.

export const BOC_PRICE = '$398'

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
