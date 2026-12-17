// WHERE A CLAIM GOES NEXT (owner 2026-12-17, "a payment gateway that can take her in directly"). A claim link may carry
// `?then=business` or `?then=collective`: once the owner claims, they land on their Space's plan page on Yearly, where the
// Founding Year is, instead of the bare Space. One link then does claim, sign-in and checkout in order. Anything else in
// `then` is ignored, so the param can never send anyone off-site. PURE: no React, no IO.
import type { FoundingYearPlan } from '@/lib/billing/founding-year'

/** Narrow a `?then=` value to a Founding Year plan, or null. */
export function claimThenPlan(value: string | string[] | undefined | null): FoundingYearPlan | null {
  const v = Array.isArray(value) ? value[0] : value
  return v === 'business' || v === 'collective' ? v : null
}

/** Where the claimer lands: the plan page on Yearly for a named plan, else the Space itself. */
export function claimLandingHref(slug: string, then: FoundingYearPlan | null): string {
  return then ? `/spaces/${slug}/settings/billing?plan=${then}&period=year` : `/spaces/${slug}?claimed=1`
}

/** The claim page's own path, keeping the plan, for the sign-in round trip. */
export function claimPagePath(token: string, then: FoundingYearPlan | null): string {
  return then ? `/spaces/claim/${token}?then=${then}` : `/spaces/claim/${token}`
}
