// Where the design's page links land in this app. The export links its own static files
// (People.html, Spaces.html, Features.html#f-zaps, Join.html, Pricing.html); these are the routes
// that serve those pages here. One table, so a route move is one edit.
//
//   People.html    -> /the-community  The people-facing marketing page. /people is the MEMBER directory
//                                     ((main)/people), so the design's "For people" page cannot take it.
//   Spaces.html    -> /spaces
//   Features.html  -> /features       (app/(marketing)/features, new with the Frequency rebuild)
//   Join.html      -> /join           (BETA_CTA_HREF: signup is one door for both readers, ADR-1197)
//   Pricing.html   -> /pricing
//   Stories.html   -> (hidden)        app/(marketing)/stories is parked until three real stories exist
//                                     (owner ruling 2026-10-14); /stories 302s to /the-community.

import { BETA_CTA_HREF } from '@/lib/site'

export const SITE = {
  people: '/the-community',
  peopleNear: '/the-community#near',
  peopleFirstNight: '/the-community#first-night',
  spaces: '/spaces',
  spacesMap: '/spaces#map',
  join: BETA_CTA_HREF,
  /** The town calendar: what's on this week, guest RSVP with no account (LIVE-3273). */
  happening: '/discover/events',
  // Every operator door (open a Space, set up your page, launch, Spotlight) opens the wizard that needs no account
  // (LIVE-1969, ADR-1933; owner 2026-11-02): never the member sign-up first.
  createSpace: '/create-a-space',
  pricing: '/pricing',
  features: '/features',
} as const

/** A Features anchor: `feature('f-zaps')` -> `/features#f-zaps`; `feature('people')` -> `/features#people`. */
export function feature(id: string): string {
  return `${SITE.features}#${id}`
}
