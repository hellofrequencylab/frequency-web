import { resolveHostingSpaceIdFromRow } from '@/lib/events/host-space'
import { upcomingEventFloor } from '@/lib/events/upcoming-floor'
// Spaces DIRECTORY discovery reads (ENTITY-SPACES-BUILD §A/§B, Phase 1 / Epic 1.8). The one
// query the in-app directory at /spaces calls to list the NETWORKED entity Spaces a member can
// browse: practitioners, businesses, organizations, coaching academies, event spaces.
//
// The discovery boundary is TWO gates (ADR-811 §3): `spaces.visibility = 'network'`
// (ENTITY-SPACES-SYSTEM §1.3, the operator's listed/walled choice) AND `spaces.network_connected = true`
// (the Community Collective world switch — a standalone / Independent Space has left the graph, so it is
// never surfaced in cross-network discovery even if it is otherwise "network"-visible). Both must hold.
// The seeded ROOT space (the Frequency app itself) is excluded — it is the platform, not a listed entity.
// `visibility` is not in the generated DB types yet, so it is reached through an untyped client (ADR-246,
// the codebase pattern for not-yet-typed columns — see lib/spaces/membership.ts, lib/page-settings/store.ts).
//
// FAIL-SAFE by construction: any error (or a pre-migration column) yields `[]`, so the directory
// degrades to an empty state rather than throwing. REQUEST-CACHED (React.cache) keyed on the
// filter args, so the page renders it at most once per request.

import { cache } from 'react'
import { profileCanonicalSite, type ProfileCanonicalSite } from '@/lib/sites/profile-canonical'
import { createAdminClient } from '@/lib/supabase/admin'
import { isTransientReadFailure, listReadFailClosed } from '@/lib/discover'
import { listFollowedSpaceIds } from './follows'
import { normalizeSpaceType } from './types'
import type { SpaceType } from './types'
import { spaceKind, spaceKindPillLabel, readProfileData } from './profile-data'
// The earned-exposure score the default sort orders by (LIVE-262). PURE and shared with the nightly
// rollup, so the directory and `space_standing` can never disagree about what standing means.
import { careScore, standingScore, type StandingResult } from './standing'
import { isSpaceKind, type SpaceKind } from './categories'
import { readListedLow, sinkListedLow } from './listed-low'
import { isSubjectKey, SUBJECTS } from '@/lib/taxonomy/subjects'
import { readHeaderCtaPreference, resolveHeaderCta } from './header-cta'
// The logo-backdrop reader is PURE and dependency-light (it and its module import only the focal-point
// math), so it is safe to pull into a module the sitemap reaches — same import lib/layout/cover-scrim.ts
// already makes of its neighbour in this file.
import { readLogoBackdrop, type LogoBackdrop } from '@/app/(main)/spaces/[slug]/manage/layout/preferences'
import { defaultPrimaryCtaLabel } from './profile-config'
import { foundingBadgesForSpaces } from '@/lib/founding/status'
import { SERIES_COLUMNS, countSeriesBy, type SeriesRow } from '@/lib/events/series'
// The profile-tab reader below re-uses the SAME pure gates the tab pages and the profile nav read,
// so the sitemap can never disagree with what a visitor is actually offered.
import { isConsoleSpaceType } from './types'
import { readSpaceSpotlight } from '@/lib/spaces/spotlight'
import { readStorefrontConfig } from './storefront'
import { canSeeSpaceContactTab, readContactFormContent } from './contact-tab'
import { isReservedSlug } from './profile-pages'
import { spaceFunctionDef, spaceFunctionEnabled } from './functions'
// The Book page's widget rule, shared with components/widgets/entity/entity-cta.tsx so the sitemap
// advertises /book on the same Focus the page renders on (SCAN-787).
import { bookPageKind, ctaKindFor } from './cta-kind'
import { isThinSpotlightText } from '@/lib/seo/thin-spotlight'
import { isThinSpace } from '@/lib/seo/thin-space'
// The circle statuses a public list may show, from the circles module's own definition rather than
// retyped here — a second copy of ['forming','active'] is a drift waiting to happen.
import { LISTABLE_CIRCLE_STATUS } from '@/lib/circles/visibility'
import { activeBoostIds } from '@/lib/crew/boost'
// 🔴 `./profile-pages` is DELIBERATELY NOT IMPORTED HERE, and the reason is the build budget, not
// taste. `readProfilePages` is the canonical reader for the operator's custom page list, but its
// MODULE imports `@/lib/page-editor/templates/space` -> `@/lib/page-editor/config`, which imports
// EVERY Puck block component in the editor. This module is reachable from `app/sitemap.ts` (a ROOT
// metadata file) and from every /spaces + /discover/spaces function, so importing it would multiply
// that whole registry across them — the exact fan-out AGENTS.md's deploy-safety section names.
// `declaredPageSlugs` below re-states the slug rule instead, and lib/spaces/discovery.test.ts pins
// it against the real `readProfilePages` so the restatement cannot drift from the canonical one.

/** The one resolved action a directory card paints (the operator-configured header CTA, resolved to a
 *  real surface label + href off the Space base path). */
interface NetworkedSpaceAction {
  label: string
  href: string
}

/** One networked Space as the directory consumes it — the brand anchor, the type + category, the
 *  resolved action, and a few cheap stats. Camel-cased; only the fields a directory card needs. */
export interface NetworkedSpace {
  /** Public website canonical candidate; resolved only by sitemap, never a grant. */
  canonicalSite?: ProfileCanonicalSite | null
  id: string
  slug: string
  /** Display brand name when set, else the plain Space name (resolved here so cards stay dumb). */
  name: string
  type: SpaceType
  /** The Space's KIND (what shape of thing it is, ADR-887). Read from preferences.profileData.kind
   *  (falling back to the legacy `category` key); a null / unknown value reads as 'business'. */
  kind: SpaceKind
  /** The label the kind pill DISPLAYS: the operator's custom pill-name override when set, else the
   *  kind's own label. Keeps `kind` for taxonomy/filtering while the pill can read a custom word. */
  kindLabel: string
  /** One-line positioning. Null when the Space hasn't set one. */
  tagline: string | null
  /** Operator-supplied logo URL, or null. Rendered via a plain <img> (an arbitrary URL). */
  logoUrl: string | null
  /** The operator's chosen backdrop for that logo (preferences.logoBackdrop, default 'plate'). The
   *  directory card draws the SAME BrandAnchor chip the Space profile does, so a Space that asked for
   *  a bare mark has to be asked here too — a card that answered 'plate' for everyone is how a
   *  transparent logo ended up in a white square it had explicitly opted out of. */
  logoBackdrop: LogoBackdrop
  /** Operator-supplied cover/banner image URL (spaces.cover_image_url), or null. Leads the card. */
  coverUrl: string | null
  /** The city the Space says it is in (spaces.city, city-level only, never a street), or null. The
   *  city landing pages filter on it (SCAN-675); a card never paints it. */
  city: string | null
  /** The card's action button: the operator-configured header CTA resolved to a label + href off the
   *  Space base path (`/spaces/<slug>`). Total (always resolves to at least the per-type default), so
   *  never null in practice; typed nullable so a card can defend against it. */
  action: NetworkedSpaceAction | null
  /** The row's `spaces.updated_at`, or null when unset. Consumed by the sitemap as `<lastmod>`
   *  (LIVE-197). See the COLS note: the column has no trigger behind it, so it is a floor on
   *  freshness rather than a precise edit time, and a null is emitted as NO lastmod. */
  updatedAt: string | null
  /** Count of ACTIVE members of this Space (space_members), or null when omitted/unavailable. */
  memberCount: number | null
  /** Count of members who FOLLOW this Space (space_follows), or null when unavailable. */
  followerCount: number | null
  /** Count of this Space's UPCOMING, non-cancelled, published events (events.starts_at > now), or null
   *  when unavailable. */
  upcomingEventCount: number | null
  /** Whether this Space is an ACTIVE Founding Business (a founding_members row, status='active'), so the
   *  card can paint the founding mark. Resolved for the WHOLE page in one batched read (never per card).
   *  A boolean only: the founder's locked rate is a private commercial term and never leaves the reader.
   *
   *  🔴 IT IS A BADGE, NOT A RANKING SIGNAL. Founding status is the one commercial term that reaches
   *  this row, and it is deliberately read AFTER the standing score is computed and never passed into
   *  it (see `standingFor` below). Exposure is earned; a founder's rate buys a mark on a card and
   *  nothing else. */
  isFoundingBusiness: boolean
  /** This Space's STANDING in [0, 1] (LIVE-262, lib/spaces/standing.ts): the earned-exposure score
   *  the default sort orders by. Computed from counts this read already fetches, plus the nightly
   *  rollup's two extra signals when `space_standing` has a row. Never reads a plan or a payment. */
  standing: number
  /** The resolved standing detail (which signals were measured, and each one's saturated value), so
   *  the operator receipt page can explain the number instead of asserting it. */
  standingDetail: StandingResult
  /** True when a Crew member gave this Space a Boost in the last 7 days (LIVE-756, lib/crew/boost.ts).
   *  A MARK only (owner ruling 2026-10-06, "Circles only"): the card shows a Boosted badge, and the
   *  directory order ignores it. Exposure here is earned, never sold (LIVE-262). */
  boosted: boolean
  /** True when an operator picked this Space for the directory's Featured row
   *  (`preferences.directoryFeatured`, set from /admin/spaces/[id], LIVE-1018). A MARK for the row
   *  only: like the Founding badge it never enters the standing score, so exposure stays earned. */
  directoryFeatured: boolean
  /** True when an operator set this Space to list low (`preferences.listedLow`, LIVE-3964,
   *  lib/spaces/listed-low.ts): every sort but A to Z puts it after the rest, and no lead row picks it. */
  listedLow: boolean
  /** True when the profile is too empty to index (SCAN-1617, lib/seo/thin-space.ts): no arranged page, under
   *  a dozen words about itself and no upcoming events. The sitemap leaves it out and the page says noindex. */
  thin?: boolean
}

/** The operator's Featured pick, read from the preferences blob. Total: anything but `true` is off. */
export function readDirectoryFeatured(preferences: unknown): boolean {
  if (!preferences || typeof preferences !== 'object' || Array.isArray(preferences)) return false
  return (preferences as Record<string, unknown>).directoryFeatured === true
}

/** How the catalog is ordered. `standing` (earned placement, LIVE-262) is the default; `name` is
 *  A–Z; `newest` is most-recently created first; `members` is most members first. An unknown or
 *  absent value falls back to `standing`. */
export type SpaceSort = 'standing' | 'name' | 'newest' | 'members'

/** The valid `?sort=` values, in the order the control offers them. */
export const SPACE_SORTS: readonly SpaceSort[] = ['standing', 'name', 'newest', 'members'] as const

/** The catalog's DEFAULT ordering. Was the alphabetical sort until 2026-09-09; see
 *  lib/spaces/standing.ts for why that was the single worst thing about this surface. */
export const DEFAULT_SPACE_SORT: SpaceSort = 'standing'

/** The filters the directory passes in. All optional; absent = unfiltered. */
interface DiscoveryFilters {
  /** Narrow to one entity type (practitioner / business / organization / coaching / event_space). */
  type?: string
  /** Free-text query over name / brand name / slug (case-insensitive substring). */
  q?: string
  /** When set with `onlyFollowed`, the viewer whose follows the directory intersects against (the
   *  "Following" filter). */
  followerProfileId?: string | null
  /** Narrow the result to the Spaces `followerProfileId` follows (the "Following" pill). Ignored
   *  when no `followerProfileId` is given (a signed-out viewer follows nothing). */
  onlyFollowed?: boolean
  /** Narrow to one SUBJECT (the shared vocabulary, lib/taxonomy/subjects.ts — the directory's primary
   *  pills, ADR-887). Absent, 'all', or an off-list value = no subject filter. There is no default
   *  subject, so a Space that never picked one matches no subject pill. */
  subject?: string
  /** Narrow to one KIND (business / practitioner / coach / studio / maker / venue). Absent, 'all', or
   *  an unknown value = no kind filter. Resolved in APP CODE through the same total reader the card
   *  pill uses (spaceKind: legacy `category` fallback + 'business' default), so the 'business' filter
   *  also matches Spaces that never picked one and pre-migration rows filter exactly like migrated
   *  ones. */
  kind?: SpaceKind | 'all' | string
  /** Catalog ordering: standing (earned, default) / name (A–Z) / newest (created_at desc) /
   *  members (member count desc). */
  sort?: SpaceSort
}

/** Optional pagination window for the paged directory read. Absent = the whole (bounded) set. */
interface DiscoveryPage {
  /** Max rows in the returned page. Absent = no slice (return from `offset` to the end). */
  limit?: number
  /** Rows to skip before the page (0-based). Absent = 0. */
  offset?: number
}

/** True when `value` is one of the four known sorts. PURE. */
function isSpaceSort(value: unknown): value is SpaceSort {
  return typeof value === 'string' && (SPACE_SORTS as readonly string[]).includes(value)
}

/** Coerce an arbitrary `?sort=` value to a known SpaceSort, defaulting to DEFAULT_SPACE_SORT (the
 *  earned standing order, LIVE-262). Kept here so the page + the query share one definition of the
 *  valid set (no drift). PURE. */
export function normalizeSpaceSort(value: string | null | undefined): SpaceSort {
  return isSpaceSort(value) ? value : DEFAULT_SPACE_SORT
}

// The columns the directory projects. `visibility` is selected too (it's the discovery filter) but
// is reached through the untyped client below, so it never hits the typed-row overload. `created_at`
// backs the "Newest" sort.
// `preferences` is projected so each row can resolve its subject + kind + its operator-configured
// header CTA action in app code (all live in the jsonb blob).
// `updated_at` is projected for ONE consumer: app/sitemap.ts, which turns it into the `<lastmod>` on
// every Space URL (LIVE-197). Until it was here the Space section was the largest dynamic set in the
// sitemap with no lastmod at all, so a crawler had no way to tell which of ~20 profiles had changed.
// ⚠️ HONESTY NOTE: `spaces` has NO set_updated_at trigger and most write paths (including
// updateSpaceProfile) do not stamp the column, so for many rows this reads as the row's creation
// time. That is a WEAK lastmod, not a false one -- it never claims a change that did not happen --
// but it is why the sitemap treats it as optional rather than synthesising a date when it is absent.
// `city` rides along for the city landing pages (SCAN-675): /discover/cities/<slug> and
// /discover/places/<slug> filter this list on citySlug(city) so a city page can show the local
// Spaces located there, the same way it already shows that city's Circles and events.
const COLS =
  'id, slug, name, type, status, brand_name, brand_logo_url, cover_image_url, tagline, about, city, created_at, updated_at, preferences, domain, parent_id, owner_profile_id'

/** The jsonb path to a Space's stored SUBJECT (preferences.profileData.subject), used to filter in the
 *  DB. A missing path reads as NULL, which matches no subject (there is no default subject). The KIND
 *  filter deliberately does NOT get a DB path: its legacy-key fallback + 'business' default live in the
 *  spaceKind reader, so it filters in app code over the bounded fetch (same as the Following filter)
 *  and can never drift from what the card pill shows. */
const SUBJECT_PATH = 'preferences->profileData->>subject'

// `spaces.visibility` / `spaces.brand_*` aren't fully in the generated DB types, so reach the table
// through an untyped `from` accessor (ADR-246) and type the builder loosely here — the same shape
// lib/spaces/membership.ts uses for the not-yet-typed space_members table.
type SpaceDiscoveryRow = {
  id: string
  slug: string
  name: string
  type: string
  status: string
  brand_name: string | null
  brand_logo_url: string | null
  cover_image_url: string | null
  tagline: string | null
  about?: string | null
  city: string | null
  created_at: string | null
  updated_at: string | null
  preferences: unknown
  domain?: string | null
  parent_id?: string | null
  owner_profile_id?: string | null
}

// A real PromiseLike (not a hand-typed `then`), so a thunk that builds one is what
// `listReadFailClosed` retries: every attempt awaits a FRESH builder.
type SpacesQuery = {
  select: (cols: string) => SpacesQuery
  eq: (col: string, val: string | boolean) => SpacesQuery
  neq: (col: string, val: string) => SpacesQuery
  or: (filter: string) => SpacesQuery
  order: (col: string, opts: { ascending: boolean }) => SpacesQuery
  limit: (n: number) => SpacesQuery
} & PromiseLike<{ data: SpaceDiscoveryRow[] | null; error: unknown; status?: number }>

type CountRow = { space_id: string }

type MembersCountQuery = {
  select: (cols: string) => MembersCountQuery
  eq: (col: string, val: string) => MembersCountQuery
  in: (col: string, vals: string[]) => MembersCountQuery
  then: (
    resolve: (r: { data: CountRow[] | null; error: unknown }) => unknown,
  ) => Promise<unknown>
}

type FollowsCountQuery = {
  select: (cols: string) => FollowsCountQuery
  in: (col: string, vals: string[]) => FollowsCountQuery
  then: (
    resolve: (r: { data: CountRow[] | null; error: unknown }) => unknown,
  ) => Promise<unknown>
}

/** The upcoming-events read is a ROW read, not a tally: it carries the series columns so the count
 *  can fold occurrences into gatherings (LIVE-198). */
type UpcomingEventRow = SeriesRow & { space_id: string | null }

type EventsCountQuery = {
  select: (cols: string) => EventsCountQuery
  eq: (col: string, val: string | boolean) => EventsCountQuery
  gt: (col: string, val: string) => EventsCountQuery
  in: (col: string, vals: string[]) => EventsCountQuery
  then: (
    resolve: (r: { data: UpcomingEventRow[] | null; error: unknown }) => unknown,
  ) => Promise<unknown>
}

/** The untyped admin-client `spaces` builder (visibility/brand_* aren't in the generated types). */
function spacesTable(): SpacesQuery {
  const db = createAdminClient() as unknown as { from: (table: string) => SpacesQuery }
  return db.from('spaces')
}

/** The untyped `space_members` builder (the table isn't in the generated types yet, ADR-246). */
function membersTable(): MembersCountQuery {
  const db = createAdminClient() as unknown as { from: (table: string) => MembersCountQuery }
  return db.from('space_members')
}

/** The untyped `space_follows` builder (the table isn't in the generated types yet, ADR-246). */
function followsCountTable(): FollowsCountQuery {
  const db = createAdminClient() as unknown as { from: (table: string) => FollowsCountQuery }
  return db.from('space_follows')
}

/** The `events` builder, reached loosely so the not-yet-projected filter columns type cleanly. */
function eventsTable(): EventsCountQuery {
  const db = createAdminClient() as unknown as { from: (table: string) => EventsCountQuery }
  return db.from('events')
}

// A defensive ceiling so the query can never scan an unbounded table; filtering rides over this set.
// A generous headroom for any realistic count of networked Spaces in the directory.
export const DISCOVERY_FETCH_LIMIT = 200

/** PostgREST `.or()` escaping: a value placed inside `ilike.*…*` must not carry the syntax
 *  characters that delimit the filter list (`,` `(` `)`) or the wildcard (`*`/`%`). Strip them so a
 *  crafted query can't break out of the OR group; the remaining substring still matches sensibly. */
function sanitizeQuery(q: string): string {
  return q.trim().replace(/[,()*%]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)
}

/**
 * A grouped-count read's outcome. `null` means THE READ DID NOT HAPPEN (a missing table, an error,
 * an empty id set): the signal was not measured. A Map means it did, and an id absent from the Map
 * genuinely has a count of zero.
 *
 * 🔴 That distinction is load-bearing for the standing score (lib/spaces/standing.ts): renormalising
 * over PRESENT signals is only safe if "not measured" and "measured as zero" are different values.
 * Read the other way, a Space with no followers would be scored as though followers were unreadable
 * and would have its remaining signals re-weighted upward, which rewards emptiness. The CARD keeps
 * its old behaviour and shows nothing for either case; only the score reads the difference.
 */
type CountsRead = Map<string, number> | null

/** Count ACTIVE members per Space across a set of ids — one grouped read, fail-safe to `null`
 *  (so a missing space_members table or any error just omits the signal). Cheap: a single query
 *  over the leading-column space_id index, counted in app code over the matched ids only. */
async function memberCountsFor(spaceIds: string[]): Promise<CountsRead> {
  if (spaceIds.length === 0) return null
  try {
    const counts = new Map<string, number>()
    const result = (await membersTable()
      .select('space_id')
      .eq('status', 'active')
      .in('space_id', spaceIds)) as { data: CountRow[] | null; error: unknown }
    if (result.error || !result.data) return null
    for (const row of result.data) {
      counts.set(row.space_id, (counts.get(row.space_id) ?? 0) + 1)
    }
    return counts
  } catch {
    return null
  }
}

/** Count FOLLOWERS per Space across a set of ids — one grouped read over space_follows, fail-safe to
 *  `null` (a missing table or any error just omits the signal). Batched over the matched ids only,
 *  the SAME shape as memberCountsFor (no N+1). */
async function followerCountsFor(spaceIds: string[]): Promise<CountsRead> {
  if (spaceIds.length === 0) return null
  try {
    const counts = new Map<string, number>()
    const result = (await followsCountTable()
      .select('space_id')
      .in('space_id', spaceIds)) as { data: CountRow[] | null; error: unknown }
    if (result.error || !result.data) return null
    for (const row of result.data) counts.set(row.space_id, (counts.get(row.space_id) ?? 0) + 1)
    return counts
  } catch {
    return null
  }
}

/**
 * Count UPCOMING GATHERINGS per Space across a set of ids — one grouped read over `events` for the
 * non-cancelled, published rows starting after now, fail-safe to an empty map. Batched over the
 * matched ids only (no N+1), mirroring memberCountsFor.
 *
 * 🔴 IT COUNTS SERIES, NOT ROWS (LIVE-198 / SERIES-COUNT). Recurrence is MATERIALISED (ADR-007), so a
 * weekly series is ~9 rows inside the cron's 60-day horizon and this card said "9 upcoming events"
 * about ONE gathering. Measured on production 2026-09-07: 21 upcoming rows across the community are
 * 5 gatherings, and the two Spaces that run a weekly series each showed 9 where 1 is true. The fold
 * that the directory's own event LISTS use is the same one that counts here (countSeriesBy →
 * collapseSeriesRows), so the number on the card and the cards on the calendar cannot drift.
 *
 * The read therefore selects SERIES_COLUMNS + id + starts_at rather than `space_id` alone; it was
 * already a row read (never `head: true`), so this costs four columns, not a second query.
 */
async function upcomingEventCountsFor(spaceIds: string[]): Promise<CountsRead> {
  if (spaceIds.length === 0) return null
  try {
    const result = (await eventsTable()
      .select(`space_id, id, starts_at, ${SERIES_COLUMNS}`)
      .eq('is_cancelled', false)
      .eq('status', 'published')
      .gt('starts_at', new Date().toISOString())
      .in('space_id', spaceIds)) as { data: UpcomingEventRow[] | null; error: unknown }
    if (result.error || !result.data) return null
    // No `upcomingFrom` here: the query already applied the floor, and the fold must not re-apply a
    // DIFFERENT one. dropCancelled (default) is defence in depth over the `is_cancelled` predicate.
    return countSeriesBy(result.data, (row) => row.space_id)
  } catch {
    return null
  }
}

// ── The nightly rollup's three extra signals (LIVE-263, LIVE-456) ────────────────────────────────
//
// `gatherings` (held), `rooms` (open Circles) and `attendance` (people a host marked present) are
// the three signals the directory cannot get from the counts it already fetches: one needs the
// PAST event window, one a whole extra table, and one the two seat tables joined back onto that
// past window. The nightly rollup (lib/spaces/standing-rollup.ts) computes all three for every
// networked Space and stores them in `space_standing`; this read pulls them back in ONE batched
// query, the same shape as every count above.
//
// FAIL-SAFE, AND THE FAIL-SAFE IS THE FEATURE: before the migration applies, or on any error, this
// returns null, all three signals are simply not measured, and the score renormalises over the
// four the live read has. The directory degrades from v1 to v0 rather than to nothing. A stored row
// that predates the attendance column reads it as 0, which is also what every row held on the day
// the column arrived (0 marks platform-wide, 2026-09-21).

/** One `space_standing` row as the directory consumes it (the three rollup-only signals). */
type StandingRollupRow = {
  space_id: string
  gatherings_held: number | null
  rooms: number | null
  attendance: number | null
}

type StandingQuery = {
  select: (cols: string) => StandingQuery
  in: (col: string, vals: string[]) => StandingQuery
  then: (
    resolve: (r: { data: StandingRollupRow[] | null; error: unknown }) => unknown,
  ) => Promise<unknown>
}

/** The untyped `space_standing` builder (the table is newer than the generated types, ADR-246). */
function standingTable(): StandingQuery {
  const db = createAdminClient() as unknown as { from: (table: string) => StandingQuery }
  return db.from('space_standing')
}

/** The rollup's gatherings-held + rooms + attendance counts per Space. `null` = the rollup is not
 *  readable, so none of the three is measured for anyone in this pass (see CountsRead). */
async function rollupSignalsFor(
  spaceIds: string[],
): Promise<{ gatherings: Map<string, number>; rooms: Map<string, number>; attendance: Map<string, number> } | null> {
  if (spaceIds.length === 0) return null
  try {
    const result = (await standingTable()
      .select('space_id, gatherings_held, rooms, attendance')
      .in('space_id', spaceIds)) as { data: StandingRollupRow[] | null; error: unknown }
    if (result.error || !result.data) return null
    // ZERO rows for the WHOLE page is "the rollup has not run", not "every Space has none". The
    // table can exist for days before the first nightly pass fills it, and reading that window as
    // seven measured zeros would flatten the directory instead of degrading it to the live counts.
    // Once ANY row comes back the rollup has run, and a Space missing from it genuinely has none.
    if (result.data.length === 0) return null
    const gatherings = new Map<string, number>()
    const rooms = new Map<string, number>()
    const attendance = new Map<string, number>()
    for (const row of result.data) {
      gatherings.set(row.space_id, Number(row.gatherings_held) || 0)
      rooms.set(row.space_id, Number(row.rooms) || 0)
      attendance.set(row.space_id, Number(row.attendance) || 0)
    }
    return { gatherings, rooms, attendance }
  } catch {
    return null
  }
}

/**
 * List the NETWORKED entity Spaces for the in-app directory. Returns Spaces where
 * `visibility = 'network'` AND `network_connected = true` (ADR-811 §3) and `status = 'active'`, excluding
 * the root space, optionally narrowed by
 * `type` and a free-text `q` over name/brand/slug. Each row carries its brand anchor, type, tagline,
 * a cheap active-member count, and its STANDING (the earned-exposure score, LIVE-262).
 *
 * Ordered by `sort`: newest (created_at desc) and name (A–Z) in the DB; standing (the DEFAULT) and
 * members after the grouped count read, in app code, because both need counts that arrive
 * separately. FAIL-SAFE on a database answer: `[]` with one log line. A TRANSPORT failure that
 * outlasts the retry ladder is REPORTED (`TransientReadError`, LIVE-331), so app/sitemap.ts
 * abandons that regeneration and the /discover/spaces hubs keep their last good copy rather than
 * caching an empty directory for an hour. REQUEST-CACHED.
 */
export const listNetworkedSpaces = cache(
  async ({ type, q, followerProfileId, onlyFollowed, subject, kind, sort }: DiscoveryFilters = {}): Promise<NetworkedSpace[]> => {
    try {
      // The "Following" filter: resolve the viewer's followed Space ids up front. A signed-out viewer
      // (no profile) follows nothing, so the filtered directory is correctly empty. Fail-safe to an
      // empty set, so any error just yields no matches rather than throwing.
      const followedIds = onlyFollowed ? await listFollowedSpaceIds(followerProfileId ?? null) : null
      if (onlyFollowed && (!followedIds || followedIds.size === 0)) return []

      // Narrow to one type only when a known, non-empty value is passed (a stray param is ignored).
      const wantType = (type ?? '').trim()
      // Free-text: case-insensitive substring over name, brand name, and slug.
      const needle = sanitizeQuery(q ?? '')
      // DB ordering: newest sorts by created_at desc; everything else rides the DB in NAME order.
      // "Standing" (the default) and "Most members" both need counts that arrive separately, so they
      // are re-sorted in app code below — and name is what their ties fall back to, which is why the
      // DB order underneath them is name rather than arbitrary. A stable base order matters here:
      // the pager slices the sorted set, so an unstable tie-break would reshuffle rows across pages.
      const wantSort = normalizeSpaceSort(sort)

      // The query is a THUNK so the retry ladder awaits a fresh builder per attempt (LIVE-331).
      const build = () => {
        let query = spacesTable()
          .select(COLS)
          .eq('visibility', 'network')
          .eq('network_connected', true) // the collective world gate (ADR-811 §3): standalone Spaces are walled off
          .eq('status', 'active')
          .neq('type', 'root')

        if (wantType) query = query.eq('type', wantType)

        // Narrow to one SUBJECT when a KNOWN key is passed ('all' / absent / off-list = no filter). The
        // subject lives in the preferences jsonb (SUBJECT_PATH) and has NO default, so a plain literal
        // match is exact: a Space that never picked a subject matches no subject pill.
        if (isSubjectKey(subject)) {
          query = query.eq(SUBJECT_PATH, subject)
        }

        if (needle) {
          const like = `*${needle}*`
          // Name, brand and slug, plus what the Space says about itself (tagline), where it is (city) and
          // the subject door whose label the words name ("yoga" finds Movement only if the label says so).
          const bySubject = SUBJECTS.filter((s) => s.label.toLowerCase().includes(needle.toLowerCase())).map(
            (s) => `${SUBJECT_PATH}.eq.${s.key}`,
          )
          query = query.or(
            [
              `name.ilike.${like}`,
              `brand_name.ilike.${like}`,
              `slug.ilike.${like}`,
              `tagline.ilike.${like}`,
              `city.ilike.${like}`,
              ...bySubject,
            ].join(','),
          )
        }

        const ordered =
          wantSort === 'newest'
            ? query.order('created_at', { ascending: false })
            : query.order('name', { ascending: true })
        return ordered.limit(DISCOVERY_FETCH_LIMIT)
      }

      // A database answer logs and resolves `[]` here; a transport failure throws past the catch
      // below, which is the point (see the docblock).
      const data = await listReadFailClosed<SpaceDiscoveryRow>('networked_spaces', build)
      // The "Following" filter intersects the networked set with the viewer's follows (computed
      // above). When it's off, `followedIds` is null and every networked row passes.
      const followedRows = followedIds ? data.filter((r) => followedIds.has(r.id)) : data

      // The KIND filter runs in APP CODE through the same total reader the card pill keys on
      // (spaceKind: canonical `kind`, legacy `category` fallback, 'business' default), so the
      // 'business' pill matches Spaces that never picked one and pre-migration rows filter exactly
      // like migrated ones — one semantics, no jsonb-path twin to drift. 'all' / unknown = no filter.
      const rows = isSpaceKind(kind)
        ? followedRows.filter((r) => spaceKind({ preferences: r.preferences }) === kind)
        : followedRows

      // The cheap per-Space stats: three grouped reads over just the matched ids (each fail-safe to no
      // counts, each batched the SAME way — one query per stat, no N+1). Run together.
      // The Founding Business marks ride the SAME batched pass: ONE query for the whole page, keyed by
      // space id, so adding the badge to the card costs no per-card read (no N+1). Fail-safe to an empty
      // Map, in which case no card is badged.
      const ids = rows.map((r) => r.id)
      const [memberCounts, followerCounts, upcomingCounts, foundingBadges, rollup, boostedIds] = await Promise.all([
        memberCountsFor(ids),
        followerCountsFor(ids),
        upcomingEventCountsFor(ids),
        foundingBadgesForSpaces(ids),
        rollupSignalsFor(ids),
        activeBoostIds('space', ids),
      ])

      const spaces = rows.map((r) => {
        const type = normalizeSpaceType(r.type)
        const base = `/spaces/${r.slug}`
        // The card action = the operator-configured header CTA, resolved to a real surface off the base
        // path (falls back to the per-type default label + /book when unset). resolveHeaderCta is total.
        const resolved = resolveHeaderCta(
          readHeaderCtaPreference(r.preferences),
          base,
          defaultPrimaryCtaLabel(type),
        )
        // ── STANDING (LIVE-262) ──────────────────────────────────────────────────────────────
        // Every input is a count this read already fetched, or a field already on the row. A signal
        // the read could not measure is passed as `null` and renormalises away (lib/spaces/standing.ts);
        // a signal it DID measure as zero is passed as 0 and counts.
        //
        // 🔴 Note what is NOT here: `foundingBadges` is resolved in the same batch and is not passed
        // in, and no plan, tier, entitlement or seat count is read anywhere in this function. That
        // is the invariant of this phase, and it is checked by a source-shape test.
        const profile = readProfileData(r.preferences)
        const standingDetail = standingScore({
          gatherings: rollup ? rollup.gatherings.get(r.id) ?? 0 : null,
          attendance: rollup ? rollup.attendance.get(r.id) ?? 0 : null,
          rooms: rollup ? rollup.rooms.get(r.id) ?? 0 : null,
          upcoming: upcomingCounts ? upcomingCounts.get(r.id) ?? 0 : null,
          audience: followerCounts ? followerCounts.get(r.id) ?? 0 : null,
          commons: memberCounts ? memberCounts.get(r.id) ?? 0 : null,
          care: careScore({
            tagline: r.tagline,
            logoUrl: r.brand_logo_url,
            coverUrl: r.cover_image_url,
            subject: profile.subject ?? null,
            about: profile.about ?? null,
            offerings: profile.offerings?.length ?? 0,
            socials: profile.socials?.length ?? 0,
          }),
        })

        return {
          id: r.id,
          slug: r.slug,
          name: r.brand_name?.trim() || r.name,
          type,
          kind: spaceKind({ preferences: r.preferences }),
          kindLabel: spaceKindPillLabel({ preferences: r.preferences }),
          canonicalSite: profileCanonicalSite({ id: r.id, slug: r.slug, domain: r.domain ?? null, parentId: r.parent_id, ownerProfileId: r.owner_profile_id, preferences: r.preferences }),
          tagline: r.tagline?.trim() || null, // Populated from the row (Wave B); the card omits it when null.
          logoUrl: r.brand_logo_url,
          logoBackdrop: readLogoBackdrop(r.preferences),
          coverUrl: r.cover_image_url,
          city: r.city?.trim() || null,
          updatedAt: r.updated_at ?? null,
          action: { label: resolved.label, href: resolved.href },
          memberCount: memberCounts?.get(r.id) ?? null,
          followerCount: followerCounts?.get(r.id) ?? null,
          upcomingEventCount: upcomingCounts?.get(r.id) ?? null,
          isFoundingBusiness: foundingBadges.get(r.id)?.isFounding === true,
          standing: standingDetail.score,
          standingDetail,
          boosted: boostedIds.has(r.id),
          directoryFeatured: readDirectoryFeatured(r.preferences),
          listedLow: readListedLow(r.preferences),
          thin: isThinSpace({
            preferences: r.preferences,
            about: r.about,
            tagline: r.tagline,
            upcomingEvents: upcomingCounts ? upcomingCounts.get(r.id) ?? 0 : null,
          }),
        }
      })

      // "Standing" (the DEFAULT) orders by the earned score, desc. Ties fall back to name, which is
      // also the DB order underneath, so the result is stable and a page boundary never reshuffles.
      // "Most members" orders by the resolved active-member count (desc); a Space with no count
      // sinks to the bottom, ties fall back to name so the order stays stable. Name/Newest keep the
      // DB order above.
      // A Crew Boost (LIVE-756) does NOT move a Space here: the owner ruled Boosts lift Circles only,
      // and a boosted Space carries a mark on its card instead. The default order stays the earned
      // standing (LIVE-262: exposure is earned, never sold).
      if (wantSort === 'standing') {
        spaces.sort((a, b) => b.standing - a.standing || a.name.localeCompare(b.name))
      } else if (wantSort === 'members') {
        spaces.sort((a, b) => (b.memberCount ?? -1) - (a.memberCount ?? -1) || a.name.localeCompare(b.name))
      }

      // LISTED LOW (owner 2026-12-15, LIVE-3964): a Space set to list low follows every other Space in
      // every order but A to Z, which is a lookup, not a ranking.
      return wantSort === 'name' ? spaces : sinkListedLow(spaces, (s) => s.listedLow)
    } catch (err) {
      // A transport failure is REPORTED, never swallowed (LIVE-331): the sitemap and the discover
      // hubs decide what a failed regeneration means. Anything else is the deterministic class
      // (a thrown bug, a sub-read that broke): one log line, and the empty directory it always was.
      if (isTransientReadFailure(err)) throw err
      console.error('[spaces/discovery] listNetworkedSpaces failed', err)
      return []
    }
  },
)

/** A page of the directory: the sliced rows + the TOTAL matching the filters (so the UI can render a
 *  pager for 12 / 24 / 48 per page). */
interface NetworkedSpacePage {
  spaces: NetworkedSpace[]
  /** Total networked Spaces matching the filters, BEFORE the page slice. */
  total: number
}

/**
 * A PAGINATED view of the directory. Resolves the full filtered + sorted set once (via the request-cached
 * listNetworkedSpaces, so no extra DB work), then slices to the requested window and returns the total.
 * Slicing happens in app code because the "Following" filter + the "members" sort already run there, so a
 * DB-level offset could not see the final order. Absent `limit` / `offset` returns the whole set (total
 * unchanged). FAIL-SAFE: an empty page + 0 total on any error. REQUEST-CACHED (keyed on filters + window).
 */
export const listNetworkedSpacesPage = cache(
  async (filters: DiscoveryFilters = {}, page: DiscoveryPage = {}): Promise<NetworkedSpacePage> => {
    const all = await listNetworkedSpaces(filters)
    const total = all.length
    const start = Math.max(0, page.offset ?? 0)
    const spaces =
      page.limit === undefined ? all.slice(start) : all.slice(start, start + Math.max(0, page.limit))
    return { spaces, total }
  },
)


// ── The public Space PROFILE TAB routes, for the sitemap (LIVE-184) ─────────────────────────────
//
// `app/(main)/spaces/[slug]/(profile)/` holds seven crawlable siblings beside the profile root —
// book, calendar, circles, collaborators, reviews, shop and the operator's own custom `[page]`s.
// Every one routes its metadata through `spaceProfileMetadata`, which stamps a per-tab title and
// its OWN canonical, and none of them sets `robots.index = false`. So all seven are indexable, and
// until this reader existed the sitemap advertised none of them: ~7 tabs x ~20 networked Spaces of
// crawl-through-only URLs, including the two (/shop and /calendar) that carry the commercial and
// local-intent content an answer engine actually wants.
//
// THE RULE THIS READER EXISTS TO KEEP: an empty tab never gets a URL. Each segment below is gated
// the way the PAGE gates itself (or, where the page renders an honest empty state rather than
// 404ing, the way `buildSpaceProfileNav` gates the tab), so the sitemap can never submit a URL that
// resolves to "Nothing here yet." That is the same shape `podcastRoutes` already uses in the
// sitemap: advertise the index only when the Space has >= 1 of the thing behind it.
//
// ONE grouped read per signal, never one per Space — the N+1 the podcast section was rewritten to
// remove. FAIL-SAFE throughout: any error yields fewer URLs, never a wrong one.

/** The three constants `declaredPageSlugs` restates from `lib/spaces/profile-pages.ts`
 *  (`HOME_SLUG`, `SLUG_RE` + `MAX_SLUG_LEN`, and `MAX_PROFILE_PAGES - 1`). Named rather than
 *  inlined so the parity test can say exactly what it is comparing against. */
const PROFILE_HOME_SLUG = 'home'
const PAGE_SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const PAGE_SLUG_MAX = 40
const MAX_CUSTOM_PAGES = 5

/** The operator's declared CUSTOM page slugs off a preferences blob, in declared order, with the
 *  system `home` page dropped (it renders the profile root's own doc and canonicalises there).
 *
 *  A deliberate, TESTED restatement of `readProfilePages` — see the import note above for why this
 *  module cannot reach for the canonical one. Same rule, same order, same cap: lowercase kebab,
 *  1..40 chars, no duplicates, at most `MAX_PROFILE_PAGES - 1` custom pages. Reserved slugs are not
 *  filtered here and do not need to be: `push()` already refuses a segment a static tab claimed, and
 *  a reserved slug that got past write-side validation is shadowed by its static sibling anyway.
 *  PURE, and fail-safe to [] on any malformed shape. */
function declaredPageSlugs(preferences: unknown): string[] {
  const rec = preferences && typeof preferences === 'object' ? (preferences as Record<string, unknown>) : null
  const raw = rec?.pages
  if (!Array.isArray(raw)) return []
  const out: string[] = []
  const seen = new Set<string>()
  for (const row of raw) {
    if (!row || typeof row !== 'object') continue
    const slug = String((row as { slug?: unknown }).slug ?? '').trim().toLowerCase()
    if (slug === PROFILE_HOME_SLUG) continue
    if (slug.length === 0 || slug.length > PAGE_SLUG_MAX) continue
    if (!PAGE_SLUG_RE.test(slug)) continue
    // RESERVED SLUGS, which this local reimplementation never applied. `readProfilePages` drops a
    // page whose slug collides with a static sibling, because the static route wins the routing and
    // the custom page never renders — so advertising it here pointed the sitemap at a URL that
    // shows something else entirely. It was latent for `people` and `discussion` already and would
    // have been a third case with `contact` (LIVE-502). The canonical set is the one source.
    if (isReservedSlug(slug)) continue
    if (seen.has(slug)) continue
    seen.add(slug)
    out.push(slug)
    if (out.length >= MAX_CUSTOM_PAGES) break
  }
  return out
}

/** One advertisable profile tab: the Space's slug + the path segment under it. `segment` is a
 *  single path segment (`shop`, or an operator page slug); the caller joins it. */
interface SpaceProfileTabRoute {
  slug: string
  segment: string
  /** The Space row's `updated_at` (LIVE-197), or null. Carried so the tab entries take the same
   *  weak-but-honest lastmod as the profile root rather than none at all. */
  updatedAt: string | null
}

// The tab reader projects MORE than the directory does: `entitlements` (the per-Space function
// on/off switches that gate Shop / Reviews / Circles), `mode_variant` (the Focus that picks which
// widget the Book page leads with) and `updated_at`. It deliberately does NOT reuse COLS — the
// directory pays for a card's worth of columns on every /spaces render, and this pays for a gate's
// worth once an hour behind the sitemap's revalidate.
const TAB_COLS = 'id, slug, type, mode_variant, updated_at, preferences, entitlements, time_zone, about'

type SpaceTabRow = {
  time_zone?: string | null
  id: string
  slug: string
  type: string
  mode_variant: string | null
  updated_at: string | null
  preferences: unknown
  entitlements: unknown
  /** The Space's About text, which decides whether its Spotlight is worth a search result (SCAN-1277). */
  about?: string | null
}

/** A loose builder for the grouped presence reads below (`.in()` / `.is()` / `.gte()` are not on the
 *  narrow query types above, and none of these tables is fully in the generated types). */
type PresenceQuery = {
  select: (cols: string) => PresenceQuery
  eq: (col: string, val: string | boolean) => PresenceQuery
  in: (col: string, vals: readonly string[]) => PresenceQuery
  is: (col: string, val: null) => PresenceQuery
  gte: (col: string, val: string) => PresenceQuery
  or: (filter: string) => PresenceQuery
  limit: (n: number) => PresenceQuery
} & PromiseLike<{ data: unknown[] | null; error: unknown; status?: number }>

function presenceTable(table: string): PresenceQuery {
  const db = createAdminClient() as unknown as { from: (t: string) => PresenceQuery }
  return db.from(table)
}

/** Read one grouped presence signal into a Set of space ids. `pick` names the column holding the
 *  space id on the returned rows (collaborations carry two). FAIL-SAFE: an empty Set.
 *
 *  ⚠️ No `.limit()`, so PostgREST's own `max_rows` is the ceiling. That is a deliberate asymmetry
 *  with the commerce caps in app/sitemap.ts: those DROP entities, this one only drops the SIGNAL
 *  that an entity has a tab, and a signal read past the ceiling costs at most a tab URL a Space
 *  could have had. It can never advertise one it should not, which is the direction that matters. */
async function presenceIds(
  build: (q: PresenceQuery) => PresenceQuery,
  table: string,
  cols: string,
  pick: (row: Record<string, unknown>) => string | null,
): Promise<Set<string>> {
  const found = new Set<string>()
  // One presence read gates one tab segment for every Space, so a swallowed transport failure here
  // would silently drop that segment's URLs across the whole sitemap (LIVE-331). A database answer
  // still fails safe to "no Space has it"; transport is reported and reaches the tab reader's catch.
  const rows = await listReadFailClosed<Record<string, unknown>>(`space_presence_${table}`, () =>
    build(presenceTable(table).select(cols)),
  )
  for (const row of rows) {
    const id = pick(row)
    if (id) found.add(id)
  }
  return found
}

/** Whether a Space would offer the public Contact tab, from its preferences alone. Mirrors the nav
 *  gate (lib/spaces/contact-tab.ts) minus the manager-at-zero arm, which is a viewer fact and means
 *  nothing to a crawler. Pure, so the sitemap and the menu cannot disagree about what exists. */
function spaceOffersContactTab(preferences: unknown): boolean {
  const p = readProfileData(preferences)
  return canSeeSpaceContactTab({
    spaceType: 'business',
    hasFormBlock: Object.keys(readContactFormContent(preferences)).length > 0,
    hasContactFacts: !!(p.address || p.phone || p.email || p.hours || p.website),
    canManage: false,
  })
}

/**
 * The networked Space hosting an event (SCAN-1272): slug and display name, or null.
 *
 * The explicit host (`events.host_space_id`) wins, else the placement Space (`events.space_id`),
 * the order the member event page attributes in (ADR-800/819). The Space must sit inside the
 * discovery boundary (network visibility, connected, active), so a private or standalone Space is
 * never named on a public event page or in its structured data. The root Space is NOT a host
 * (LIVE-075): every event inherits it on insert, so naming it would put the platform's brand on a
 * member's personal event. The one resolver (lib/events/host-space.ts) decides. Service-role reads of ids, a slug and a name; nothing
 * else leaves. FAIL-SOFT: any failure is null, which leaves the event page as it was.
 */
export async function getEventHostSpace(eventId: string): Promise<{ slug: string; name: string } | null> {
  try {
    const db = createAdminClient() as unknown as {
      from: (table: string) => {
        select: (cols: string) => {
          eq: (col: string, val: string) => {
            maybeSingle: () => PromiseLike<{ data: { host_space_id?: string | null; space_id?: string | null } | null; error: unknown }>
          }
        }
      }
    }
    const { data: ev, error: evError } = await db.from('events').select('host_space_id, space_id').eq('id', eventId).maybeSingle()
    const spaceId = evError || !ev ? null : await resolveHostingSpaceIdFromRow({ space_id: ev.space_id ?? null, host_space_id: ev.host_space_id })
    if (!spaceId) return null
    const { data, error } = await spacesTable()
      .select('id, slug, name, brand_name')
      .eq('id', spaceId)
      .eq('visibility', 'network')
      .eq('network_connected', true)
      .eq('status', 'active')
      .limit(1)
    const row = error ? null : data?.[0]
    if (!row?.slug) return null
    return { slug: row.slug, name: row.brand_name?.trim() || row.name }
  } catch {
    return null
  }
}

/**
 * Every public profile TAB URL worth advertising, across the networked Spaces — the set the sitemap
 * emits at priority 0.5 beneath each profile's 0.6.
 *
 * Gates, per segment, matched to the page (or, where the page renders an honest empty, to the nav):
 *   · `book`         — by what the Book page would show a VISITOR (`ctaKindFor`, the page's own
 *                      widget rule, SCAN-787). The page never 404s, but its surface renders an
 *                      honest empty state at zero: a membership Focus (the business default) needs
 *                      >= 1 ACTIVE tier, a donations Focus (the nonprofit default) needs a published
 *                      ACTIVE ask. The booking, enroll and tickets Focuses stay advertised for now
 *                      (no presence read yet), so a Space on those loses nothing it had.
 *   · `calendar`     — >= 1 upcoming PUBLIC event. Mirrors the OWNED half of
 *                      `spaceHasPublicUpcomingEvents` (published, not cancelled, public/unlisted,
 *                      not removed, not demo, starting today or later). It deliberately omits that
 *                      reader's accepted-SHARE half, which needs a per-Space read: this emits a
 *                      SUBSET, so a Space whose only upcoming events are shared in loses a URL it
 *                      could have had, and no Space ever gains one it should not.
 *   · `community`    — not root, the wall not members-only, and >= 1 visible top-level wall post
 *                      (the same rows `space_wall_feed` returns; ADR-1938).
 *   · `circles`      — the `circles` function ON, type is not root (the tab redirects there), and
 *                      >= 1 listed, joinable-status circle.
 *   · `collaborators`— >= 1 ACCEPTED collaboration, either direction.
 *   · `reviews`      — the `reviews` function ON and >= 1 VISIBLE review. The page itself renders an
 *                      empty wall rather than 404ing, so the >= 1 is the sitemap's own honest-empty
 *                      rule, not the route's.
 *   · `memberships`  — the `memberships` function ON and >= 1 ACTIVE tier. The page itself renders
 *                      an operator prompt rather than 404ing at zero tiers, so the >= 1 is the
 *                      sitemap's own honest-empty rule (and the nav's), not the route's.
 *   · `shop`         — the storefront PUBLISHED, a console Space type, and the `shop` function ON.
 *                      All three are exactly what the route double-gates on before it 404s.
 *   · `<page>`       — each operator-declared custom page (`declaredPageSlugs`: the
 *                      `readProfilePages` list minus `home`, which renders the profile root's doc
 *                      and canonicalises there).
 *
 * FAIL-SAFE on a database answer: `[]` with one log line. A TRANSPORT failure is REPORTED
 * (`TransientReadError`, LIVE-331), the same contract as listNetworkedSpaces. REQUEST-CACHED.
 */
export const listNetworkedSpaceProfileTabs = cache(async (): Promise<SpaceProfileTabRoute[]> => {
  try {
    // The SAME discovery boundary the directory applies (ADR-811 §3) — private and standalone
    // Spaces are isolated OUT by construction, so a walled Space can never leak a tab URL.
    const rows = await listReadFailClosed<SpaceTabRow>('networked_space_tabs', () =>
      spacesTable()
        .select(TAB_COLS)
        .eq('visibility', 'network')
        .eq('network_connected', true)
        .eq('status', 'active')
        .neq('type', 'root')
        .order('slug', { ascending: true })
        .limit(DISCOVERY_FETCH_LIMIT),
    )

    if (rows.length === 0) return []
    const ids = rows.map((r) => r.id)

    // Stored starts_at values are local wall-clock UTC parts. Group the existing scoped
    // presence reads by each Space's local day (at most three worldwide), never by raw UTC
    // date or a true-instant bound. A known Space zone wins; unknown/invalid falls back HOME.
    const now = new Date()
    const eventDayGroups = new Map<string, string[]>()
    for (const row of rows) {
      const floor = upcomingEventFloor(now, row.time_zone)
      const group = eventDayGroups.get(floor) ?? []
      group.push(row.id)
      eventDayGroups.set(floor, group)
    }
    const eventPresence = Promise.all([...eventDayGroups].map(([fromDayIso, groupIds]) =>
      presenceIds(
        (q) =>
          q
            .eq('status', 'published')
            .eq('is_cancelled', false)
            .in('visibility', ['public', 'unlisted'])
            .is('removed_at', null)
            .gte('starts_at', fromDayIso)
            .in('space_id', groupIds),
        'events',
        'space_id',
        (r) => (typeof r.space_id === 'string' ? r.space_id : null),
      )
    )).then(groups => new Set(groups.flatMap(group => [...group])))

    const [withEvents, withCircles, withReviews, withTiers, withAsks, collabHost, collabPartner, withWallPosts, membersOnlyWalls, withServices, withWindows] = await Promise.all([
      eventPresence,
      presenceIds(
        // AXIS 1 in SQL, exactly as listPublicSpaceCircles spells it: `unlisted` is nullable and a
        // NULL row is a LISTED row, so a bare `.eq('unlisted', false)` would be wrong.
        (q) =>
          q
            .in('status', [...LISTABLE_CIRCLE_STATUS])
            .or('unlisted.is.null,unlisted.eq.false')
            .in('space_id', ids),
        'circles',
        'space_id',
        (r) => (typeof r.space_id === 'string' ? r.space_id : null),
      ),
      presenceIds(
        (q) => q.eq('status', 'visible').in('space_id', ids),
        'space_reviews',
        'space_id',
        (r) => (typeof r.space_id === 'string' ? r.space_id : null),
      ),
      // MEMBERSHIPS (LIVE-509). `is_active` is nullable and a NULL row is an ACTIVE row — the same
      // trap the circles read above spells out for `unlisted` — so this is `.or(is.null,eq.true)`
      // rather than a bare `.eq('is_active', true)`. It mirrors readTiers' own `is_active !== false`.
      presenceIds(
        (q) => q.or('is_active.is.null,is_active.eq.true').in('space_id', ids),
        'space_membership_tiers',
        'space_id',
        (r) => (typeof r.space_id === 'string' ? r.space_id : null),
      ),
      // DONATION ASKS (SCAN-787). The Book page of a donations-Focus Space renders DonateMember,
      // which shows a visitor "No fund posted yet" unless the Space's single ask exists and is
      // active. `is_active` is nullable and a NULL row is ACTIVE, mirroring readAsk's own
      // `is_active !== false`, so this is the same `.or()` shape the tiers read uses.
      presenceIds(
        (q) => q.or('is_active.is.null,is_active.eq.true').in('space_id', ids),
        'space_donation_asks',
        'space_id',
        (r) => (typeof r.space_id === 'string' ? r.space_id : null),
      ),
      presenceIds(
        (q) => q.eq('status', 'accepted').in('host_space_id', ids),
        'space_collaborations',
        'host_space_id',
        (r) => (typeof r.host_space_id === 'string' ? r.host_space_id : null),
      ),
      presenceIds(
        (q) => q.eq('status', 'accepted').in('collaborator_space_id', ids),
        'space_collaborations',
        'collaborator_space_id',
        (r) => (typeof r.collaborator_space_id === 'string' ? r.collaborator_space_id : null),
      ),
      // COMMUNITY WALL (ADR-1938, LIVE-2079). The same posts `space_wall_feed` returns: top-level,
      // not hidden, on this Space's wall.
      presenceIds(
        (q) => q.is('parent_id', null).is('hidden_at', null).eq('visibility', 'cluster').in('scope_space_id', ids),
        'posts',
        'scope_space_id',
        (r) => (typeof r.scope_space_id === 'string' ? r.scope_space_id : null),
      ),
      // A wall the owner made members-only is a locked page to a crawler, so it gets no URL.
      presenceIds(
        (q) => q.eq('read_access', 'members').in('space_id', ids),
        'space_wall_settings',
        'space_id',
        (r) => (typeof r.space_id === 'string' ? r.space_id : null),
      ),
      // BOOKABLE (BOOK-002). An active service and a weekly window make the Book page lead with
      // booking whatever the Focus says (cta-kind.ts bookPageKind), so the sitemap reads both too.
      presenceIds(
        (q) => q.eq('active', true).in('space_id', ids),
        'space_service_types',
        'space_id',
        (r) => (typeof r.space_id === 'string' ? r.space_id : null),
      ),
      presenceIds(
        (q) => q.in('space_id', ids),
        'space_availability',
        'space_id',
        (r) => (typeof r.space_id === 'string' ? r.space_id : null),
      ),
    ])

    const shopDef = spaceFunctionDef('shop')
    const reviewsDef = spaceFunctionDef('reviews')
    const circlesDef = spaceFunctionDef('circles')
    const membershipsDef = spaceFunctionDef('memberships')

    const out: SpaceProfileTabRoute[] = []
    for (const r of rows) {
      const type = normalizeSpaceType(r.type)
      const updatedAt = r.updated_at ?? null
      // One URL per segment, per Space. `RESERVED_PAGE_SLUGS` blocks `book` but NOT `shop`,
      // `reviews`, `circles`, `calendar` or `collaborators`, so an operator can declare a custom
      // page whose slug collides with a static sibling — the static route wins the routing and the
      // custom page never renders, but without this the sitemap would advertise that URL twice.
      const seen = new Set<string>()
      const push = (segment: string) => {
        if (seen.has(segment)) return
        seen.add(segment)
        out.push({ slug: r.slug, segment, updatedAt })
      }
      // A function switch lives in the `entitlements` blob; a missing def reads as ENABLED, the same
      // fail-open the nav and the routes use.
      const enabled = (def: ReturnType<typeof spaceFunctionDef>) =>
        !def || spaceFunctionEnabled({ entitlements: r.entitlements }, def)

      // BOOK (SCAN-787). Advertised on the SAME rule EntityCta renders on for a visitor: the widget
      // the Space's Focus leads with must have something to show. A membership surface at zero
      // tiers and a donate surface with no published ask are the two default-Focus empty states,
      // the LIVE-184 defect (an empty tab with a URL) that every other gate here prevents.
      const ctaKind = bookPageKind(ctaKindFor(type, r.mode_variant), withServices.has(r.id) && withWindows.has(r.id))
      const bookShowsSomething =
        ctaKind === 'membership'
          ? withTiers.has(r.id) // MembershipJoin lists tiers whatever the function switch says
          : ctaKind === 'donate'
            ? withAsks.has(r.id)
            : ctaKind !== undefined
      if (bookShowsSomething) push('book')
      if (withEvents.has(r.id)) push('calendar')
      // COMMUNITY (ADR-1938, LIVE-2079). Every non-root Space has the wall; it is advertised when a
      // visitor can read it (not members-only) and it has at least one post (the LIVE-184 rule).
      if (type !== 'root' && withWallPosts.has(r.id) && !membersOnlyWalls.has(r.id)) push('community')
      if (enabled(circlesDef) && type !== 'root' && withCircles.has(r.id)) push('circles')
      if (collabHost.has(r.id) || collabPartner.has(r.id)) push('collaborators')
      if (enabled(reviewsDef) && withReviews.has(r.id)) push('reviews')
      // MEMBERSHIPS (LIVE-509). Advertised on the SAME condition the tab renders on for a VISITOR:
      // the function on and at least one active tier. The manager-at-zero arm is deliberately not
      // mirrored, for the same reason it is not mirrored for `contact` — a crawler is not a manager,
      // and an empty tab with a URL is the LIVE-184 defect itself.
      if (type !== 'root' && enabled(membershipsDef) && withTiers.has(r.id)) push('memberships')
      // CONTACT (LIVE-502). Advertised on the SAME condition the tab renders on — the operator has
      // authored a contact form or published a way to reach them — so the sitemap never points at a
      // tab a visitor would not be offered. Read from preferences, which this query already selects,
      // so it costs no extra round trip. The manager-at-zero arm is deliberately NOT mirrored: a
      // crawler is not a manager, and an empty tab with a URL is the LIVE-184 defect itself.
      if (type !== 'root' && spaceOffersContactTab(r.preferences)) push('contact')
      if (readStorefrontConfig(r.preferences).published && isConsoleSpaceType(type) && enabled(shopDef)) {
        push('shop')
      }
      // SPOTLIGHT (LIVE-853). The Space's link page, advertised only once its owner has published it:
      // the page 404s until then (app/spaces/[slug]/spotlight). Read from preferences, no extra trip.
      // A Spotlight whose Space has written almost nothing About itself stays out (SCAN-1277): the
      // page says noindex on the same rule (lib/seo/thin-spotlight.ts).
      if (!isThinSpotlightText(r.about) && readSpaceSpotlight(r.preferences).published) push('spotlight')
      for (const pageSlug of declaredPageSlugs(r.preferences)) push(pageSlug)
    }
    return out
  } catch (err) {
    // Same rule as listNetworkedSpaces: transport is reported, a thrown bug logs and empties.
    if (isTransientReadFailure(err)) throw err
    console.error('[spaces/discovery] listNetworkedSpaceProfileTabs failed', err)
    return []
  }
})
