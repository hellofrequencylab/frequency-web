// WHICH SHELF A CIRCLE SITS ON (LIVE-1020, ADR-1843; order ruled 2026-12-09). The Circles index groups
// circles by who runs them, derived from fields every circle already has, so nothing is stored and
// nothing drifts:
//
//   community  a member started it to keep their neighbors connected (no real Space owns it)
//   frequency  a House Circle: one of Frequency's own programs (Mindless, Meld, MoFlow, Wildheart,
//              Hearts on Fire), named by Space or by slug below, or an operator-featured / hub circle
//              no Space owns
//   business   a local Business or Non Profit Space runs it
//
// A Space no longer carries a built-in Circle (ADR-1938): its member wall is the Community page, so
// there is no "space" shelf any more.
//
// Order on the page (owner, 2026-12-09): Community first, House second, local Spaces last, so the
// Circles neighbors start are never buried under programs or commerce. Program rooms (Business Hours,
// course cohorts) are unlisted and reached from their course or pricing page, not from browse.

export type CircleKind = 'frequency' | 'community' | 'business'

/** House program Circles named one by one, for a program Circle that lives on another Space. Named,
 *  not inferred, so adding one is one line and a miss is never silent. They stay House even when a Space
 *  owns them. `meld-royal-temple` is archived (owner, 2026-12-09): Meld now has its own `meld` Space. */
export const FREQUENCY_PRIMARY_SLUGS: readonly string[] = ['meld-royal-temple', 'wildheart-primary-circle']

/** The Spaces that ARE Frequency's house programs. Every Circle they own is a House Circle. */
export const HOUSE_PROGRAM_SPACE_SLUGS: readonly string[] = ['mindless', 'moflow', 'heart-on-fire', 'wildheart', 'meld', 'celestial-table']

/** Frequency's own Space (`hq`) holds program rooms only: Business Hours, the Business of Community
 *  cohorts, the Creator Lab cohorts. They come with something a member bought or joined and are linked
 *  from their own course or pricing page, so they never sit in a Circles browse grid, the member's own
 *  "Your Circles" grid included (owner, 2026-12-09). */
export const PROGRAM_ROOM_SPACE_SLUGS: readonly string[] = ['hq']

export function isProgramRoom(c: { spaceSlug?: string | null }): boolean {
  return !!c.spaceSlug && PROGRAM_ROOM_SPACE_SLUGS.includes(c.spaceSlug)
}

export function circleKind(c: {
  slug?: string | null
  spaceType?: string | null
  spaceSlug?: string | null
  featuredAt?: string | null
  hubId?: string | null
}): CircleKind {
  if (c.slug && FREQUENCY_PRIMARY_SLUGS.includes(c.slug)) return 'frequency'
  if (c.spaceSlug && HOUSE_PROGRAM_SPACE_SLUGS.includes(c.spaceSlug)) return 'frequency'
  const owned = !!c.spaceType && c.spaceType !== 'root'
  if (owned) return 'business'
  if (c.featuredAt || c.hubId) return 'frequency'
  return 'community'
}
