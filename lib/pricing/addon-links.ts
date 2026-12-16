// WHERE EACH ADD-ON IS BOUGHT (owner 2026-10-22: "linked paths to addon / purchase"). Every add-on card on
// /pricing gets one button. This module decides the destination; the route /pricing/add/[key] looks up who is
// asking and calls it. PURE: no React, no IO, no money.
import { CONTACT_EMAIL } from '@/lib/site'
import { pickSpaceHref } from '@/lib/spaces/pick-space'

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
}

const TARGETS: Record<string, AddOnTarget> = {
  custom_domain: { label: 'Add a domain', inSpace: '/manage/layout' },
  collective_space: { label: 'Add a Space', inSpace: '/settings/billing' },
  network_chapter: { label: 'Add a chapter', inSpace: '/settings/chapters' },
  network_package: { label: 'Choose yearly', inSpace: '/settings/billing' },
  network_sites: { label: 'Add a site', inSpace: '/settings/websites' },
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
