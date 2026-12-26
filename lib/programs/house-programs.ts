// THE HOUSE PROGRAMS, SET UP THE SAME WAY (owner 2026-12-09: "Core programs are the seed and where we
// teach from, program circles are led by community members").
//
// Every house Program has the same five parts, and this file names them so a page can link them:
//   - the Program row     topical_channels (owner_space_id NULL), slug `channelSlug`
//   - the Program Space   spaces.slug `spaceSlug`: Frequency's home for it, run by @frequency
//   - the home Circle     circles.slug `homeCircleSlug` on that Space: where Frequency teaches it and
//                         trains hosts. It is the Program's home, so it wears no Chapter badge
//   - the Starter         circle_templates.slug `starterSlug`: the Program's blueprint (the channel's
//                         template_id points at it) and the plan any member starts their own Circle from
//   - the kit + to-do     Program Library (/admin/program-library), keyed by the channel
//
// ONE BELONGING RULE (ADR-2041, owner 2026-12-26): a Circle runs a Program when the Program is one of its
// Channels. Starting from the Program's Starter adds that Channel (lib/circles/remix.ts); a Circle started
// from the Starter before that rule (circles.origin_template_id) still counts. The Chapter badge is
// automatic: every published Circle running a Program, other than its home, is a Chapter of it. This
// replaces the 2026-12-01 rule that Chapters were linked by hand.
//
// PURE: no I/O. lib/programs/circle-program.ts reads the database and resolves through here.

interface HouseProgram {
  name: string
  channelSlug: string
  spaceSlug: string
  homeCircleSlug: string
  starterSlug: string
  /** What kind of program it is, for one plain line ("Frequency's meditation program"). */
  kind: string
}

export const HOUSE_PROGRAMS: readonly HouseProgram[] = [
  { name: 'Mindless', channelSlug: 'mindless', spaceSlug: 'mindless', homeCircleSlug: 'mindless-carlsbad', starterSlug: 'still', kind: 'meditation' },
  { name: 'MoFlow', channelSlug: 'moflow', spaceSlug: 'moflow', homeCircleSlug: 'moflow-encinitas', starterSlug: 'pickup', kind: 'movement' },
  { name: 'Meld', channelSlug: 'meld-community-cowork', spaceSlug: 'meld', homeCircleSlug: 'meld', starterSlug: 'meld', kind: 'coworking' },
  { name: 'Wildheart', channelSlug: 'wildheart', spaceSlug: 'wildheart', homeCircleSlug: 'wildheart-primary-circle', starterSlug: 'wildheart', kind: 'women’s' },
  { name: 'Hearts on Fire', channelSlug: 'hearts-on-fire', spaceSlug: 'heart-on-fire', homeCircleSlug: 'heart-on-fire', starterSlug: 'hearts-on-fire', kind: 'men’s' },
  // Added 2026-12-10 (owner card: Frequency's, like Meld). Its home Circle moved off Royal Temple.
  { name: 'Celestial Table', channelSlug: 'celestial-table', spaceSlug: 'celestial-table', homeCircleSlug: 'celestial-table', starterSlug: 'celestial-table', kind: 'seasonal feast' },
]

/** Starter slugs retired on 2026-12-09 when each Program got one Starter: an old link forwards to the new one. */
const RETIRED_STARTER_SLUGS: Readonly<Record<string, string>> = {
  mindless: 'still',
  moflow: 'pickup',
  'meld-community-cowork': 'meld',
}

/** The Starter an old Starter link should forward to, or null when the slug was never retired. */
export function retiredStarterForward(slug: string): string | null {
  return RETIRED_STARTER_SLUGS[slug] ?? null
}

/** Where a Circle sits in a Program: its home (Frequency teaches here) or a member's Circle of it. */
type ProgramRole = 'home' | 'circle'

export interface CircleProgram {
  program: HouseProgram
  role: ProgramRole
  /** True when this Circle wears the Program's Chapter badge: published, running it, not its home. */
  chapter?: boolean
}

/** The Chapter badge's words ("Mindless Chapter"). */
export function chapterBadge(p: HouseProgram): string {
  return `${p.name} Chapter`
}

/** The Starter page a member starts their own Circle of this Program from. */
export function starterHref(p: HouseProgram): string {
  return `/circles/starter/${p.starterSlug}`
}

/** The home Circle's member page and public page. */
export function homeCircleHref(p: HouseProgram, surface: 'member' | 'public'): string {
  return surface === 'member' ? `/circles/${p.homeCircleSlug}` : `/discover/circles/${p.homeCircleSlug}`
}

export function houseProgramByStarter(starterSlug: string | null | undefined): HouseProgram | null {
  if (!starterSlug) return null
  return HOUSE_PROGRAMS.find((p) => p.starterSlug === starterSlug) ?? null
}

export function houseProgramByChannel(channelSlug: string | null | undefined): HouseProgram | null {
  if (!channelSlug) return null
  return HOUSE_PROGRAMS.find((p) => p.channelSlug === channelSlug) ?? null
}

/** Statuses a Circle is published in. A draft or an archived Circle wears no badge. */
const PUBLISHED = new Set(['forming', 'active'])

/** Resolve a Circle to its Program. The home Circle (by slug) wins; then any Circle on the Program's Space
 *  (also a home: Frequency runs it); then a Circle carrying the Program as one of its Channels (the one
 *  rule); then a Circle started from the Program's Starter before that rule. Null otherwise. A published
 *  Circle that runs it, other than a home, is a Chapter. */
export function programForCircle(c: {
  slug?: string | null
  spaceSlug?: string | null
  originStarterSlug?: string | null
  channelSlugs?: readonly string[] | null
  status?: string | null
}): CircleProgram | null {
  const home = HOUSE_PROGRAMS.find((p) => p.homeCircleSlug === c.slug || (!!c.spaceSlug && p.spaceSlug === c.spaceSlug))
  if (home) return { program: home, role: 'home', chapter: false }
  const carried = (c.channelSlugs ?? []).map((slug) => houseProgramByChannel(slug)).find((p) => p !== null) ?? null
  const runs = carried ?? houseProgramByStarter(c.originStarterSlug)
  if (runs) return { program: runs, role: 'circle', chapter: PUBLISHED.has(c.status ?? '') }
  return null
}
