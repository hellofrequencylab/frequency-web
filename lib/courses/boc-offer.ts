// The Business of Community offer, in one small module so the pricing page and the course pages read the same line
// without pulling the editor template in. Owner ruling 2026-12-01: $398 on its own, included with a Founding Year
// paid by December 31, and sold by a 15-minute call until the house Space can take payments.

export const BOC_PRICE = '$398'
export const BOC_PRICE_LINE = `${BOC_PRICE}, or included with a Founding Year paid by December 31.`

/** The end of December 31 in Pacific (08:00 UTC on January 1). After it the Founding Year no longer includes the course. */
const BOC_BONUS_ENDS_MS = Date.parse('2027-01-01T08:00:00Z')

/** True while a Founding Year still comes with the course. */
export function bocBonusLive(nowMs: number = Date.now()): boolean {
  return nowMs < BOC_BONUS_ENDS_MS
}
