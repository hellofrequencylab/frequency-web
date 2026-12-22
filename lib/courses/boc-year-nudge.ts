// THE COURSE PUSH FOR THE FOUNDING YEAR (owner 2026-12-16, "incentivize members to register for a year using the
// workshop add-on, before January"; plan https://claude.ai/artifact/VjjXmy63P8W7tY53GTsJjs). One quiet card on a Space
// owner's Today until January 31 (Pacific; was December 31 until the owner card of 2026-12-22): a Founding Year paid by
// then puts them in the live February Run of The
// Business of Community. It names only true things: the date comes from bocBonusStage, the prices from the catalog,
// and it never counts seats (lib/journeys/paid.ts keeps scarcity derived, and quiet while there is plenty). PURE.
import { FOUNDING_YEAR } from '@/lib/billing/founding-year'
import { formatCents } from '@/lib/pricing/display'
import { BOC_PRICE, bocBonusStage } from '@/lib/courses/boc-offer'

/** The card a Space owner sees on Today, or null. Hidden after January 31, on a Collective or Network Space (the
 *  course is already included), and on a Space that already holds a Founding Year. Call it at render time. */
export function bocYearNudge(
  space: { slug: string; plan?: string | null },
  hasFoundingYear: boolean,
  nowMs: number = Date.now(),
): { title: string; body: string; cta: string; href: string } | null {
  if (bocBonusStage(nowMs) !== 'live') return null
  if (hasFoundingYear) return null
  if (/collective|network/.test(space.plan ?? '')) return null
  return {
    title: 'Join by January 31 and you are in the room February 4',
    body: `A Founding Year of Business (${formatCents(FOUNDING_YEAR.priceCents.business)}) includes The Business of Community: four live weeks on keeping your people coming back. On its own the course is ${BOC_PRICE}.`,
    cta: 'See the Founding Year',
    href: `/spaces/${space.slug}/settings/billing?plan=business&period=year`,
  }
}
