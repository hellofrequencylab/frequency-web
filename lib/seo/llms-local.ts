import 'server-only'
import { FOUNDING_PLACE, SITE_URL } from '@/lib/site'
import { getPublicCircles, PUBLIC_CIRCLES_PAGE, type PublicCircle } from '@/lib/discover'
import { listSitemapEventEntries, type SitemapEventEntry } from '@/lib/events/series-seo'
import { getSeriesDisplayConfig } from '@/lib/events/series-config'
import { listNetworkedSpaces, type NetworkedSpace } from '@/lib/spaces/discovery'
import { resolveProfileSiteCanonical } from '@/lib/sites/profile-canonical'
import { NORTH_COUNTY_TOWNS } from '@/lib/marketing/north-county'
import { eventInstant, resolveZone } from '@/lib/time/zone'

// "This week in North County San Diego" for /llms.txt and /llms-full.txt (SCAN-1564). An answer engine
// asked "what is happening in Encinitas this weekend" can only cite what the corpus names, and the
// corpus named the towns but not one event, Circle or Space in them.
//
// THE SAME PUBLIC READS THE SITEMAP MAKES, AND NO OTHER. Nothing here invents a gate:
//   - events: listSitemapEventEntries, under the operator's indexed-occurrence knob, so a series is
//     its home plus the dates its own pages index, and nothing unlisted, draft, removed, cancelled or
//     on a private Space is ever named;
//   - Circles: the public_circles RPC (listed, live Circles only);
//   - Spaces: listNetworkedSpaces (network-visible, active), minus a Space whose canonical is its own
//     domain, exactly as the sitemap drops it.
// FAIL SOFT: any read that throws drops the whole section, so the file is never half a list.

interface LocalListingOptions {
  /** How many upcoming events to name, soonest first. */
  events: number
  /** How many Circles to name. 0 leaves them out. */
  circles: number
  /** How many Spaces to name. 0 leaves them out. */
  spaces: number
  /** Markdown level of the section heading ('##' in /llms.txt, '###' in /llms-full.txt). */
  level: '##' | '###'
}

interface LocalListingInput {
  events: SitemapEventEntry[]
  circles: Pick<PublicCircle, 'slug' | 'id' | 'name' | 'city'>[]
  spaces: Pick<NetworkedSpace, 'slug' | 'name' | 'city'>[]
  now: number
}

export const LOCAL_HEADING = `This week in ${FOUNDING_PLACE}`

// A link label is one line, and a bracket would close the markdown link early.
const clean = (s: string) => s.replace(/[\r\n]+/g, ' ').replace(/\[/g, '(').replace(/\]/g, ')').trim()

/** "Saturday, January 9, 2027", the day the host typed. `starts_at` holds the event's WALL CLOCK as
 *  UTC parts (lib/time/zone.ts), so it goes through eventInstant first: formatting the raw value in
 *  Pacific named a midnight start the day before (SCAN-1565, "Enrollment opens" on Dec 8 printed as
 *  "Monday, December 7"). */
export function eventDayLabel(startsAt: string, timeZone?: string | null): string {
  const tz = resolveZone(timeZone)
  const at = eventInstant(startsAt, tz) ?? new Date(startsAt)
  return new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: tz }).format(at)
}

/** The true start instant, for "still to come" and ordering (same wall-clock convention as above). */
const startMs = (e: { startsAt: string; timeZone?: string | null }) =>
  (eventInstant(e.startsAt, resolveZone(e.timeZone)) ?? new Date(e.startsAt)).getTime()

// Founding towns first, in their own order, then any other town by name, then the rows with no city.
const TOWN_ORDER = new Map(NORTH_COUNTY_TOWNS.map((t, i) => [t.name.toLowerCase(), i]))
function byTown<T extends { city: string | null }>(rows: T[]): [string, T[]][] {
  const groups = new Map<string, T[]>()
  for (const row of rows) {
    const town = row.city?.trim() || ''
    const list = groups.get(town) ?? []
    list.push(row)
    groups.set(town, list)
  }
  const rank = (town: string) => (town === '' ? 2 : TOWN_ORDER.has(town.toLowerCase()) ? 0 : 1)
  return [...groups.entries()].sort(([a], [b]) => {
    const ra = rank(a)
    const rb = rank(b)
    if (ra !== rb) return ra - rb
    if (ra === 0) return (TOWN_ORDER.get(a.toLowerCase()) ?? 0) - (TOWN_ORDER.get(b.toLowerCase()) ?? 0)
    return a.localeCompare(b)
  })
}

/** PURE: the section's lines from rows the public reads already returned. Empty when there is nothing to name. */
export function localListingLines(input: LocalListingInput, opts: LocalListingOptions): string[] {
  const sub = opts.level === '##' ? '###' : '####'
  // A series home whose own date is past stays in the sitemap while its later dates are live; here the
  // list is dated, so only a date still to come (or under way today) is named.
  const dayAgo = input.now - 24 * 3600_000
  const events = input.events
    .filter((e) => e.title && Number.isFinite(startMs(e)))
    .filter((e) => startMs(e) >= (e.isSeriesHome ? input.now : dayAgo))
    .sort((a, b) => startMs(a) - startMs(b))
    .slice(0, Math.max(0, opts.events))
  const circles = input.circles.filter((c) => c.name && (c.slug || c.id)).slice(0, Math.max(0, opts.circles))
  const spaces = input.spaces.filter((s) => s.name && s.slug).slice(0, Math.max(0, opts.spaces))
  if (events.length + circles.length + spaces.length === 0) return []

  const out: string[] = [
    `${opts.level} ${LOCAL_HEADING}`,
    'Live listings from the public calendar and directories, kept current. Every link is a public page you can open without an account.',
  ]
  if (events.length) {
    out.push('', `${sub} Upcoming events`)
    for (const e of events) {
      const where = e.city ? `, ${clean(e.city)}` : ''
      out.push(`- [${clean(e.title as string)}](${SITE_URL}/events/${e.slug}): ${eventDayLabel(e.startsAt, e.timeZone)}${where}.`)
    }
  }
  if (circles.length) {
    out.push('', `${sub} Circles you can visit`)
    for (const [town, rows] of byTown(circles)) {
      out.push(`${town || 'Town not listed'}:`)
      for (const c of rows) out.push(`- [${clean(c.name)}](${SITE_URL}/discover/circles/${c.slug || c.id})`)
    }
  }
  if (spaces.length) {
    out.push('', `${sub} Spaces hosting community`)
    for (const [town, rows] of byTown(spaces)) {
      out.push(`${town || 'Town not listed'}:`)
      for (const s of rows) out.push(`- [${clean(s.name)}](${SITE_URL}/spaces/${s.slug})`)
    }
  }
  out.push('')
  return out
}

/** The section, read live. Any read error yields [] and the caller simply prints nothing. */
export async function localListingSection(opts: LocalListingOptions): Promise<string[]> {
  try {
    const { indexedOccurrences } = await getSeriesDisplayConfig()
    const [events, circles, spaces] = await Promise.all([
      opts.events > 0 ? listSitemapEventEntries({ occurrences: indexedOccurrences, failClosed: true }) : Promise.resolve([]),
      opts.circles > 0 ? getPublicCircles(PUBLIC_CIRCLES_PAGE, { failClosed: true }) : Promise.resolve([]),
      opts.spaces > 0 ? indexableSpaces() : Promise.resolve([]),
    ])
    return localListingLines({ events, circles, spaces, now: Date.now() }, opts)
  } catch {
    return []
  }
}

// The sitemap's Space rule: a Space whose canonical is its own website domain is advertised there, not here.
async function indexableSpaces(): Promise<NetworkedSpace[]> {
  const spaces = await listNetworkedSpaces()
  const twins = await Promise.all(spaces.map((s) => resolveProfileSiteCanonical(s.canonicalSite)))
  return spaces.filter((_, i) => twins[i] === null)
}
