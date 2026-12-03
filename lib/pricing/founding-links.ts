// WHERE A FOUNDING YEAR BUTTON GOES (owner 2026-12-01, beta launch audit card: "Public Founding section on
// /pricing"). The Founding section on /pricing and the launch emails link to /pricing/founding/<plan>. A
// visitor or a member with no Space starts a Space with the plan named (the launch ends on its billing page,
// SCAN-1362); an owner goes straight to their Space's plan page, where Yearly is the Founding Year. Unlike
// /offer, nothing here needs a session first, and nothing starts a clock. PURE: no React, no IO, no money.
import type { FoundingYearPlan } from '@/lib/billing/founding-year'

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
  // The period rides along, so a visitor who claimed the monthly Founding Business ends on Monthly, not Yearly.
  if (slugs.length === 0) return `/spaces/new?plan=${plan}&period=${period}`
  if (slugs.length > 1) return '/spaces/operating'
  // The plan page opens on the plan named, on Yearly, where the Founding price is (LIVE-2754).
  return period === 'month'
    ? `/spaces/${slugs[0]}/settings/billing?plan=${plan}&period=month`
    : `/spaces/${slugs[0]}/settings/billing?plan=${plan}&period=year`
}
