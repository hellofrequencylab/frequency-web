// WHERE A FOUNDING YEAR BUTTON GOES (owner 2026-12-01, beta launch audit card: "Public Founding section on
// /pricing"). The Founding section on /pricing and the launch emails link to /pricing/founding/<plan>.
// PAY FIRST (owner 2026-12-16, LIVE-4210): anyone with no Space yet goes to /founding/<plan>, which takes the Founding
// Year payment first and walks the name, handle and theme after. It used to start a Space and leave the payment to the
// end of the setup walk. /founder is a member page, so a visitor signs in on the way, which a payment needs anyway. An
// owner goes straight to their Space's plan page, where Yearly is the Founding Year. Nothing here starts a clock.
// PURE: no React, no IO, no money.
import type { FoundingYearPlan } from '@/lib/billing/founding-year'
import { pickSpaceHref } from '@/lib/spaces/pick-space'

/** The button's own href: always the redirect route, so the ISR page never needs to know who is looking. */
export function foundingStartHref(plan: FoundingYearPlan, period: 'year' | 'month' = 'year'): string {
  // Monthly is the Founding Business (LIVE-2952): the same door, opening the plan page on Monthly.
  return period === 'month' ? `/pricing/founding/${plan}?period=month` : `/pricing/founding/${plan}`
}

/** Resolve the destination for one person. */
export function resolveFoundingStart(
  plan: FoundingYearPlan,
  viewer: { signedIn: boolean; spaceSlugs: readonly string[] },
  period: 'year' | 'month' = 'year',
): string {
  const slugs = viewer.signedIn ? viewer.spaceSlugs : []
  // The period rides along, so a visitor who claimed the monthly Founding Business pays Monthly, not Yearly.
  if (slugs.length === 0) return founderPayFirstHref(plan, period)
  // The plan page opens on the plan named, on Yearly, where the Founding price is (LIVE-2754).
  const planPage = period === 'month' ? `/settings/billing?plan=${plan}&period=month` : `/settings/billing?plan=${plan}&period=year`
  // Several Spaces: ask which one the Year is for, then open its plan page (SCAN-1638). The bare list lost the claim.
  if (slugs.length > 1) return pickSpaceHref(planPage)
  return `/spaces/${slugs[0]}${planPage}`
}

/** The pay-first Founder page (LIVE-4210): pay the Founding Year, then name the Space and pick its theme. */
export function founderPayFirstHref(plan: FoundingYearPlan, period: 'year' | 'month' = 'year'): string {
  return period === 'month' ? `/founding/${plan}?period=month` : `/founding/${plan}`
}
