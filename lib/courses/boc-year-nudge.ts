// The owner card follows both course stages and never counts seats.
import { FOUNDING_YEAR } from '@/lib/billing/founding-year'
import { formatCents } from '@/lib/pricing/display'
import { BOC_PRICE, bocBonusStage } from '@/lib/courses/boc-offer'

/** The card a Space owner sees on Today, or null. Hidden after March 31, on a Collective or Network Space (the
 *  course is already included), and on a Space that already holds a Founding Year. Call it at render time. */
export function bocYearNudge(
  space: { slug: string; plan?: string | null },
  hasFoundingYear: boolean,
  nowMs: number = Date.now(),
): { title: string; body: string; cta: string; href: string } | null {
  const stage = bocBonusStage(nowMs)
  if (!stage) return null
  if (hasFoundingYear) return null
  if (/collective|network/.test(space.plan ?? '')) return null
  return {
    title: stage === 'live' ? 'Join before February 4 for the live course' : 'Join by March 31 for the recordings and next live run',
    body: stage === 'recordings'
      ? `A Founding Year of Business (${formatCents(FOUNDING_YEAR.priceCents.business)}) includes the course recordings and a seat in the next live run.`
      : `A Founding Year of Business (${formatCents(FOUNDING_YEAR.priceCents.business)}) includes The Business of Community: four live weeks on keeping your people coming back. On its own the course is ${BOC_PRICE}.`,
    cta: 'See the Founding Year',
    href: `/spaces/${space.slug}/settings/billing?plan=business&period=year`,
  }
}
