// WHERE EACH ADD-ON IS BOUGHT (owner 2026-10-22: "linked paths to addon / purchase"). Every add-on card on
// /pricing gets one button. This module decides the destination; the route /pricing/add/[key] looks up who is
// asking and calls it. PURE: no React, no IO, no money.
import { CONTACT_EMAIL } from '@/lib/site'
import { pickSpaceHref } from '@/lib/spaces/pick-space'
import { foundingYearOpen, type FoundingYearPlan } from '@/lib/billing/founding-year'
import { founderPayFirstHref } from '@/lib/pricing/founding-links'

interface AddOnLinkViewer {
  signedIn: boolean
  /** Slugs of the Spaces this person runs. */
  spaceSlugs: readonly string[]
}

interface AddOnTarget {
  /** The label on the button. */
  label: string
  /** The page inside one Space where this is added, relative to /spaces/<slug>. */
  inSpace?: string
  /** Where a person with no Space goes. */
  noSpace?: string
  /** A mailto subject, for the one add-on that is set up on a call. */
  contact?: string
  /** Where someone with no Space starts, signed in or not (the builder signs a visitor in on the way). */
  start?: string
  /** The plan this add-on rides on: someone with no Space buys that plan first, on its own checkout (SCAN-1641). */
  startPlan?: FoundingYearPlan
  /** Only someone who already runs that kind of Space buys this, so a signed-out visitor is asked to sign in. */
  ownersOnly?: boolean
}

/** A Network is set up on a call (locations, admins, the package): the clear next step for anyone with no Space yet. */
export const NETWORK_SETUP_HREF = '/walkthrough?length=30'

const TARGETS: Record<string, AddOnTarget> = {
  // SCAN-1641: with no Space these used to end on a bare sign-in page, then the free builder. A custom domain rides on
  // Business and a partner Space on Collective, so a visitor buys that plan first on its own checkout page.
  custom_domain: { label: 'Add a domain', inSpace: '/manage/layout', startPlan: 'business' },
  collective_space: { label: 'Add a Space', inSpace: '/settings/billing', startPlan: 'collective' },
  // Network extras are bought by a Network: a signed-out owner signs in; anyone with no Space books the setup call.
  network_chapter: { label: 'Add a location', inSpace: '/settings/chapters', start: NETWORK_SETUP_HREF, ownersOnly: true },
  network_package: { label: 'Choose yearly', inSpace: '/settings/billing', start: NETWORK_SETUP_HREF, ownersOnly: true },
  network_sites: { label: 'Add a site', inSpace: '/settings/websites', start: NETWORK_SETUP_HREF, ownersOnly: true },
  // The Network card's own button (SCAN-1641). It opened the free builder ("Always free") for everyone. An owner now
  // lands on Plan and billing on Network, where the checkout is on the page; anyone with no Space books the setup call.
  network: { label: 'Start a Network', inSpace: '/settings/billing?plan=network', start: NETWORK_SETUP_HREF },
  independent_network: { label: 'Talk to us', contact: 'Independent Network' },
  crew: { label: 'Join Crew', noSpace: '/upgrade' },
  // The Non Profit card's "Get verified" (SCAN-1640). It opened the free builder even for someone who already runs a
  // Space, where verifying is one form on Plan and billing. A Space is needed first, so with none it is still the builder.
  nonprofit: { label: 'Get verified', inSpace: '/settings/billing/verify', start: '/spaces/new?plan=nonprofit' },
}

export function addOnLabel(key: string): string | null {
  return TARGETS[key]?.label ?? null
}

/** The button's own href: always the redirect route, so the card never needs to know who is looking. */
export function addOnHref(key: string): string | null {
  const t = TARGETS[key]
  if (!t) return null
  return t.contact ? `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(t.contact)}` : `/pricing/add/${key}`
}

/** Resolve the destination for one person. Signed out goes to sign-up and comes back through the route. */
export function resolveAddOn(key: string, viewer: AddOnLinkViewer): string | null {
  const t = TARGETS[key]
  if (!t || t.contact) return null
  const back = `/pricing/add/${key}`
  const slugs = viewer.signedIn ? viewer.spaceSlugs : []
  if (!viewer.signedIn && t.ownersOnly) return `/sign-in?next=${encodeURIComponent(back)}`
  if (t.startPlan && slugs.length === 0) {
    // The pay-first page signs a visitor in on the way and sends an owner on to their own plan page.
    return foundingYearOpen() ? founderPayFirstHref(t.startPlan) : `/spaces/new?plan=${t.startPlan}`
  }
  if (t.start && slugs.length === 0) return t.start
  if (!viewer.signedIn) return `/sign-in?next=${encodeURIComponent(back)}`
  if (t.noSpace) return t.noSpace
  if (slugs.length === 0) return '/spaces/new'
  const inSpace = t.inSpace ?? ''
  // Several Spaces: ask which one, then open the same page inside it (SCAN-1638). The plan page does not say which
  // add-on was clicked, so the question carries it.
  if (slugs.length > 1) return pickSpaceHref(inSpace === '/settings/billing' ? `${inSpace}?addon=${key}` : inSpace || '/settings/billing')
  return `/spaces/${slugs[0]}${inSpace}`
}
