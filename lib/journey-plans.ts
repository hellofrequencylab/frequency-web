import { acceptedCrossListingSubjects } from '@/lib/collective/cross-listing-store'
// The "Journeys" library (backlog §Q1, ADR-087): members curate combos of
// practices — organized by the 4 Pillars — with per-item cadence + notes (ADR-096),
// and share/fork them. Building + using a PERSONAL journey is free (it rides the
// free practice loop — adopting adds its practices to your daily log); the public
// LIBRARY/marketplace is the Crew (paid) surface (publish + adopt/fork others'),
// gated in the actions. Distinct from the gamified engine (quest_*).
//
// Server-only. Writes go through the service-role admin client behind app-code
// authz (callers enforce: author owns the plan). The journey_plan* tables are new;
// until `supabase gen types` is re-run they aren't in the generated Database types,
// so this module reads/writes through an untyped admin handle (repo convention —
// see lib/practices.ts). Drop the cast after regen.
//
// ── 🔴 `import 'server-only'` IS THE POINT OF THE LINE BELOW, NOT DECORATION (LIVE-009) ──────────
// "Server-only" on line 8 was a comment, and it was not true: `journey-settings.tsx` ('use client')
// imported `normalizeJourneyMeeting` from here, so the service-role admin client,
// @supabase/supabase-js, lib/practices, lib/zaps, lib/achievements, lib/automations and a
// crypto-browserify polyfill graph were all in that page's browser bundle — none of which the
// browser can execute a line of. The directive turns the comment into a BUILD FAILURE: any client
// module that reaches this file now breaks the build instead of quietly shipping the database to a
// phone. The pure `meeting` helpers live in lib/journeys/meeting.ts so a client CAN import them.
import { HOUSE_SPACE_SLUG, isHouseProgram } from '@/lib/courses/tracks'
import { isRemixMode, remixModeFor, type RemixMode } from '@/lib/journeys/remix-policy'
import { rankCreators, sortByScore, type CreatorRank, type JourneySignals } from '@/lib/journeys/creator-rank'
import 'server-only'
import { dropSandboxRows, isSandboxSpace } from '@/lib/spaces/sandbox-guard'
import { listReadFailClosed } from '@/lib/discover'
import { createAdminClient } from '@/lib/supabase/admin'
import type { SupabaseClient } from '@supabase/supabase-js'
import { adoptPracticesForJourney, retireJourneyPracticeRows } from '@/lib/practices'
import { automaticallyAdoptsPractice, computeLegTargets, type BlockRowWithSettings } from '@/lib/journeys/leg-targets'
import type { JourneyMeeting } from '@/lib/journeys/meeting'
import { loadRootSpaceId } from '@/lib/spaces/store'
import { log } from '@/lib/log'
import {
  coHostSpacesFromRows,
  mergeOwnedAndSharedPlans,
  type CoHostSpaceRow,
  type JourneyCoHostSpace,
  type JourneyShareRow,
} from '@/lib/journeys/space-shares'

function db(): SupabaseClient {
  return createAdminClient()
}

export type PlanVisibility = 'private' | 'unlisted' | 'public'
export type PlanStatus = 'draft' | 'pending' | 'approved' | 'rejected'

/** A single Journey-page widget descriptor stored in journey_plans.page_config. The
 *  canonical widget ids + default layout live in lib/journey-page-config.ts. */
export interface PageWidgetConfig {
  id: string
  enabled: boolean
  settings?: Record<string, unknown>
}

export interface JourneyPlan {
  id: string
  slug: string
  title: string
  summary: string | null
  /** Longer "why this journey" body (markdown) — the depth that turns a combo into
   *  a course. Optional. */
  intro: string | null
  /** A single emoji giving the journey a face without an image. Optional. */
  emoji: string | null
  /** Accent color token (a pillar/brand token name, e.g. 'jade'). Optional. */
  accent: string | null
  author_id: string | null
  /** The owning Space (tenancy axis). The root space id (or null) = a personal Journey; any other
   *  Space id = it belongs to that Space (shows on its profile + manager). Drives the free-vs-paid
   *  publish lever's owner + the reassign-owner control. */
  space_id: string | null
  visibility: PlanVisibility
  fork_of: string | null
  forked_count: number
  adopt_count: number
  cover_image: string | null
  /** Cover HEADER focal point (CSS object-position "x% y%"). Null = centered default (ADR-focal). */
  cover_focus: string | null
  /** Square logo / profile image shown as the header's leading chip beside the icon. Null = icon only. */
  logo_image: string | null
  /** Header overlay style ('none' | 'shadow' | 'fade', labeled None/Shade/Blend) + optional hex color. */
  header_overlay_style: string | null
  header_overlay_color: string | null
  created_at: string
  updated_at: string
  published_at: string | null
  /** Quest this Journey is official under (null = open-library Journey). */
  quest_id: string | null
  /** Official season Journey (Guide/Mentor flagged). */
  official: boolean
  /** Quest play-window open (ISO date, inclusive). Null = always open. The Quest
   *  sequences a season's Journeys by these windows (weeks 1-4 / 5-8 / 9-12). */
  window_starts_at: string | null
  /** Quest play-window close (ISO date, inclusive). Null = no close. */
  window_ends_at: string | null
  /** Review state (default 'approved' grandfathers existing plans; ADR-197). */
  status: PlanStatus
  /** Per-Journey page layout (ordered widgets). Null = the hardcoded default. */
  page_config: PageWidgetConfig[] | null
  /** Gems granted on completion (default 30). */
  completion_gems: number
  /** Days between phase unlocks in a Run (default weekly). ADR-252. 30 = one phase each calendar
   *  month (lib/journeys/schedule.ts). */
  drip_interval_days: number
  /** Repeats each year: once every phase has opened the cycle starts again at phase 1, progress
   *  kept (owner ruling 2026-10-07). Default false. */
  ongoing: boolean
  /** Strict step order (JRN-044): a step opens once every required step before it is done. Off = any order. */
  sequential?: boolean
  /** Show a printable certificate on Journey completion. ADR-252. */
  certificate_enabled: boolean
  /** Optional Space membership tier that may enrol (LIVE-411). Null = anyone who clears the other doors. */
  space_tier_id?: string | null
  /** Meeting / format details: how a Circle gathers around the Journey. Defaults to {} (jsonb). */
  meeting: JourneyMeeting
  /** The authoring category (free text, e.g. 'Creator Lab'). PLAN_COLS has always selected it; typed
   *  optional because older fixtures build a JourneyPlan without it. */
  category?: string | null
}

// ── The Circle Meetup / Weekend Gathering shape moved to lib/journeys/meeting.ts (LIVE-009) ──────
// It is pure coercion with no imports, and `components/journey/v2/journey-settings.tsx` ('use client')
// imports `normalizeJourneyMeeting` — which dragged THIS module's whole server graph (the service-role
// admin client, @supabase/supabase-js, lib/practices, the crypto-browserify polyfills) into that
// page's browser bundle, and blocked the `import 'server-only'` above. Re-exported here so every
// server caller is unchanged; CLIENT code must import from '@/lib/journeys/meeting' directly.
export { touchpointIsEmpty, normalizeJourneyMeeting } from '@/lib/journeys/meeting'
export type { JourneyTouchpoint, JourneyMeeting } from '@/lib/journeys/meeting'

/** Block kinds an item can be (ADR-244). Existing rows are 'practice'. */
export type BlockType = 'practice' | 'lesson' | 'resource' | 'check' | 'section'

export interface JourneyPlanItem {
  id: string
  /** The practice for a 'practice' block. Empty/unused for non-practice blocks — read
   *  `block_type` first; never deref this for a lesson/section block. */
  practice_id: string
  plan_id: string
  domain_id: string | null
  sort_order: number
  note: string | null
  /** Per-journey cadence override (ADR-096). Null = the practice's own cadence. */
  cadence: string | null
  // ── Block model (ADR-244). Optional + defaulted so pre-block code is unaffected. ──
  /** Defaults to 'practice' for legacy rows that predate the column. */
  block_type?: BlockType
  /** Section nesting (a block under a 'section' block). */
  parent_id?: string | null
  /** Lesson title (non-practice blocks). */
  title?: string | null
  /** Lesson markdown body (non-practice blocks). */
  body?: string | null
  /** Lesson media: { video, images[], files[] }. */
  media?: Record<string, unknown> | null
  /** Type-specific extras (quiz options, gating, …). */
  settings?: Record<string, unknown> | null
  /** Does this block count toward course completion? Defaults true. */
  required?: boolean
  est_minutes?: number | null
  practice:
    | {
        id: string
        title: string
        description: string | null
        domain_id: string | null
        cadence: string | null
      }
    | null
}

const PLAN_COLS =
  'id, slug, title, summary, intro, emoji, accent, author_id, space_id, visibility, fork_of, ' +
  'forked_count, adopt_count, cover_image, cover_focus, logo_image, header_overlay_style, header_overlay_color, created_at, updated_at, published_at, ' +
  'quest_id, official, window_starts_at, window_ends_at, status, page_config, completion_gems, ' +
  'drip_interval_days, ongoing, sequential, certificate_enabled, difficulty, category, tags, daily_minutes, enroll_cap, space_tier_id, meeting'

const ITEM_COLS =
  'id, plan_id, practice_id, domain_id, sort_order, note, cadence, ' +
  // Block model (ADR-244). Existing rows are block_type='practice' with these null/default.
  'block_type, parent_id, title, body, media, settings, required, est_minutes, ' +
  // NOTE: est_minutes lives on journey_plan_items (the item, above), NOT on practices — embedding
  // practices(est_minutes) errored ("column practices_1.est_minutes does not exist") on every
  // journey-view load. The item's own est_minutes is the source of truth for a step's time.
  'practice:practices(id, title, description, domain_id, cadence)'

/** The url-safe ROOT of a title, before the uniqueness suffix. Split out of `slugify` for
 *  LIVE-202: the re-mint gate below has to ask "is this slug still the untitled placeholder"
 *  and "does the new title yield a real root", and neither question can be asked of a function
 *  that appends randomness. */
function slugRoot(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'journey'
  )
}

/** A url-safe slug from the title + a short random suffix (slugs are unique). */
function slugify(title: string): string {
  return `${slugRoot(title)}-${Math.random().toString(36).slice(2, 8)}`
}

/** The title `app/(main)/journeys/create-actions.ts` stamps on a journey nobody has named yet
 *  (the no-template path), plus the slug shape `updatePlan`'s re-mint reads as "this URL was
 *  never chosen by anyone". `slugify` appends `Math.random().toString(36).slice(2, 8)`, which is
 *  one to six base-36 characters, so the placeholder shape is the root plus that suffix — and
 *  nothing else, so `untitled-journey-recipes` (a real title) is never mistaken for one. */
const PLACEHOLDER_JOURNEY_TITLE = 'Untitled journey'
const PLACEHOLDER_JOURNEY_ROOT = slugRoot(PLACEHOLDER_JOURNEY_TITLE)
const PLACEHOLDER_JOURNEY_SLUG = new RegExp(`^${PLACEHOLDER_JOURNEY_ROOT}-[0-9a-z]{1,6}$`)

const touch = () => ({ updated_at: new Date().toISOString() })

// 2026-09-05 (scan2 L5-13): every mutation below used to be Promise<void> with its write unread, so
// an author saw "saved" and found the change missing on reload. Each now reads its { error } and
// returns a JourneyWriteResult the caller surfaces. The updated_at bump after a landed content write
// stays best-effort (logged): the content is on file, and a stale timestamp is not a lost edit.

/** The result of a Journey mutation: ok, or the refusal the caller should show. */
export type JourneyWriteResult = { ok: true } | { ok: false; error: string }

const WRITE_OK: JourneyWriteResult = { ok: true }
export const JOURNEY_WRITE_FAILED = 'That change did not save. Try again.'

function writeFailed(op: string, id: string, error: { message: string }): { ok: false; error: string } {
  log.error('journeys.write_failed', { op, id, error: error.message })
  return { ok: false, error: JOURNEY_WRITE_FAILED }
}

/** Bump a plan's updated_at after one of its rows changed. Logged when refused, never a failure. */
async function touchPlan(client: SupabaseClient, planId: string): Promise<void> {
  const { error } = await client.from('journey_plans').update(touch()).eq('id', planId)
  if (error) log.warn('journeys.touch_failed', { planId, error: error.message })
}

// --- Reads ----------------------------------------------------------------

/** A member's own plans, newest-touched first. */
export async function getMyPlans(authorId: string): Promise<JourneyPlan[]> {
  const { data } = await db()
    .from('journey_plans')
    .select(PLAN_COLS)
    .eq('author_id', authorId)
    .order('updated_at', { ascending: false })
  return (data as JourneyPlan[] | null) ?? []
}

/** A plan plus lightweight structure counts, for the "Your Journeys" management space. */
export interface MyPlanSummary extends JourneyPlan {
  /** Top-level weekly Phases. */
  phaseCount: number
  /** Fillable steps (practices + lessons + checks…), i.e. every block that isn't a phase/module. */
  stepCount: number
}

/** A member's own plans + their phase/step counts, newest-touched first — for the management
 *  dashboard. One extra grouped read over getMyPlans (counts the block tree in JS; the set is
 *  a single member's journeys, so it stays small). */
export async function getMyPlanSummaries(authorId: string): Promise<MyPlanSummary[]> {
  const plans = await getMyPlans(authorId)
  if (plans.length === 0) return []
  const { data } = await db()
    .from('journey_plan_items')
    .select('plan_id, block_type')
    .in('plan_id', plans.map((p) => p.id))
  const rows = (data as { plan_id: string; block_type: string | null }[] | null) ?? []
  const phaseBy = new Map<string, number>()
  const stepBy = new Map<string, number>()
  for (const r of rows) {
    const bt = r.block_type ?? 'practice'
    if (bt === 'phase') phaseBy.set(r.plan_id, (phaseBy.get(r.plan_id) ?? 0) + 1)
    else if (bt !== 'module') stepBy.set(r.plan_id, (stepBy.get(r.plan_id) ?? 0) + 1)
  }
  return plans.map((p) => ({ ...p, phaseCount: phaseBy.get(p.id) ?? 0, stepCount: stepBy.get(p.id) ?? 0 }))
}

/** The shape of several plans at once, for a library card: weekly Phases and the summed lesson minutes
 *  (each item's own est_minutes, the same source journeyFacts reads). One grouped read; a plan with no
 *  rows maps to zeros. FAIL-SAFE: a failed read returns an empty map, so a card shows no counts rather
 *  than the page failing. */
export async function planShapes(planIds: string[]): Promise<Map<string, { phaseCount: number; minutes: number }>> {
  const out = new Map<string, { phaseCount: number; minutes: number }>()
  if (planIds.length === 0) return out
  const { data, error } = await db()
    .from('journey_plan_items')
    .select('plan_id, block_type, est_minutes')
    .in('plan_id', planIds)
  if (error) {
    log.warn('journey.plan_shapes_failed', { error: error.message })
    return out
  }
  for (const r of (data as { plan_id: string; block_type: string | null; est_minutes: number | null }[] | null) ?? []) {
    const s = out.get(r.plan_id) ?? { phaseCount: 0, minutes: 0 }
    if (r.block_type === 'phase') s.phaseCount += 1
    else s.minutes += r.est_minutes ?? 0
    out.set(r.plan_id, s)
  }
  return out
}

/** Public, published plans for the open library, most-adopted first. Rejected ("needs changes")
 *  plans stay out, the same gate as listPublicJourneys and member search (JRN-003). */
export async function listPublicPlans(): Promise<JourneyPlan[]> {
  const { data } = await db()
    .from('journey_plans')
    .select(PLAN_COLS)
    .eq('visibility', 'public')
    .neq('status', 'rejected')
    .order('adopt_count', { ascending: false })
    .order('published_at', { ascending: false })
  return (data as JourneyPlan[] | null) ?? []
}

/** One creator on the "Top creators" row of the library. */
export interface LibraryCreator extends CreatorRank {
  handle: string
  displayName: string
  avatarUrl: string | null
}

/** The open library's ranking (owner 2026-12-01, lib/journeys/creator-rank.ts): the plans reordered
 *  by score and the top creators. Signals are gathered for the given public plans only. House
 *  programs (Core Courses, Frequency's own Journeys) are left out of the creator ranking: the row
 *  celebrates the community. Self-remixes and self-finishes never count. Best-effort: a failed read
 *  returns the plans in their incoming order and no creators, never an error page. */
export async function getLibraryRanking<T extends JourneyPlan>(plans: readonly T[]): Promise<{ plans: T[]; creators: LibraryCreator[] }> {
  if (plans.length === 0) return { plans: [], creators: [] }
  try {
    const client = db()
    const ids = plans.map((p) => p.id)
    const authorOf = new Map(plans.map((p) => [p.id, p.author_id]))
    const [{ data: house }, { data: done }, { data: remixRows }] = await Promise.all([
      client.from('spaces').select('id').eq('slug', HOUSE_SPACE_SLUG).maybeSingle(),
      client.from('journey_enrollments').select('plan_id, profile_id').in('plan_id', ids).not('completed_at', 'is', null).limit(20000),
      client.from('journey_plans').select('fork_of, author_id, adopt_count').in('fork_of', ids).eq('visibility', 'public').neq('status', 'rejected').limit(5000),
    ])
    const houseId = (house as { id: string } | null)?.id ?? null
    const finishes = new Map<string, number>()
    for (const r of (done ?? []) as Record<'plan_id' | 'profile_id', string>[]) {
      if (r.profile_id === authorOf.get(r.plan_id)) continue
      finishes.set(r.plan_id, (finishes.get(r.plan_id) ?? 0) + 1)
    }
    const remixes = new Map<string, { n: number; adopts: number }>()
    for (const r of (remixRows ?? []) as { fork_of: string; author_id: string | null; adopt_count: number | null }[]) {
      if (r.author_id && r.author_id === authorOf.get(r.fork_of)) continue
      const m = remixes.get(r.fork_of) ?? { n: 0, adopts: 0 }
      m.n += 1
      m.adopts += r.adopt_count ?? 0
      remixes.set(r.fork_of, m)
    }
    const signals: JourneySignals[] = plans.map((p) => ({
      planId: p.id,
      authorId: p.author_id,
      adopts: p.adopt_count ?? 0,
      finishes: finishes.get(p.id) ?? 0,
      remixes: remixes.get(p.id)?.n ?? 0,
      remixAdopts: remixes.get(p.id)?.adopts ?? 0,
    }))
    const community = signals.filter((s) => {
      const p = plans.find((x) => x.id === s.planId)!
      return !isHouseProgram({ ...p, category: p.category ?? null }, houseId)
    })
    const ranked = rankCreators(community, 6)
    const { data: people } = ranked.length
      ? await client.from('profiles').select('id, handle, display_name, avatar_url').in('id', ranked.map((r) => r.authorId)).eq('is_active', true)
      : { data: [] }
    const byId = new Map(((people ?? []) as { id: string; handle: string | null; display_name: string | null; avatar_url: string | null }[]).map((p) => [p.id, p]))
    const creators: LibraryCreator[] = []
    for (const r of ranked) {
      const p = byId.get(r.authorId)
      if (!p?.handle) continue
      creators.push({ ...r, handle: p.handle, displayName: p.display_name ?? p.handle, avatarUrl: p.avatar_url })
    }
    return { plans: sortByScore(plans, signals), creators }
  } catch (err) {
    log.warn('journeys.library_ranking_failed', { error: err instanceof Error ? err.message : String(err) })
    return { plans: [...plans], creators: [] }
  }
}

// --- Public (anon) discover reads ------------------------------------------
// The /discover/journeys route is the only PUBLIC, indexable Journey surface.
// Events/circles redact through SECURITY DEFINER RPCs because they carry precise
// location; a published library Journey carries no private data, so these reads
// go through the same admin handle the rest of this module uses, guarded in code
// to PUBLISHED, non-rejected plans only. Service-role key stays server-side.

/** Indexable library Journeys for the anon discover index — published and not
 *  rejected, most-adopted first. (Mirrors listPublicPlans but excludes rejected
 *  plans, which shouldn't be promoted on a crawlable surface.) */
export async function listPublicJourneys(opts: { failClosed?: boolean } = {}): Promise<JourneyPlan[]> {
  const query = () => db()
    .from('journey_plans')
    .select(PLAN_COLS)
    .eq('visibility', 'public')
    .neq('status', 'rejected')
    .order('adopt_count', { ascending: false })
    .order('published_at', { ascending: false })
  const data = opts.failClosed
    ? await listReadFailClosed<JourneyPlan>('sitemap.journey_plans', query)
    : (await query()).data
  return (data as JourneyPlan[] | null) ?? []
}

/** Public Journeys minus any made in a teammate's practice sandbox (LIVE-3843). Kept apart from
 *  listPublicJourneys so that reader stays one table read (its sitemap probe runs the body alone). */
export async function withoutSandboxJourneys(plans: JourneyPlan[]): Promise<JourneyPlan[]> {
  return dropSandboxRows(plans, (plan) => plan.space_id)
}

/** The public Journey library as every page shows it: listPublicJourneys without sandbox Journeys. */
export async function listPublicLibraryJourneys(): Promise<JourneyPlan[]> {
  return withoutSandboxJourneys(await listPublicJourneys())
}

/** One PUBLIC Journey + its items for the anon discover detail page. Null unless
 *  the plan is published to the open library and not rejected. */
export async function getPublicJourney(
  slug: string,
): Promise<{ plan: JourneyPlan; items: JourneyPlanItem[] } | null> {
  const base = await getPlan(slug)
  if (!base) return null
  if (base.plan.visibility !== 'public' || base.plan.status === 'rejected') return null
  if (base.plan.space_id && (await isSandboxSpace(base.plan.space_id))) return null
  return base
}

/** A plan + its ordered items (with each practice). Null if not found. */
export async function getPlan(
  slug: string,
): Promise<{ plan: JourneyPlan; items: JourneyPlanItem[] } | null> {
  const { data: planRow } = await db().from('journey_plans').select(PLAN_COLS).eq('slug', slug).maybeSingle()
  const plan = (planRow ?? null) as JourneyPlan | null
  if (!plan) return null
  const { data: itemRows } = await db()
    .from('journey_plan_items')
    .select(ITEM_COLS)
    .eq('plan_id', plan.id)
    .order('sort_order', { ascending: true })
  return { plan, items: (itemRows ?? []) as unknown as JourneyPlanItem[] }
}

/** The same load as getPlan, keyed by ID rather than slug (ADR-1398). The product page knows a
 *  Journey only by `commerce_products.journey_plan_id`, and resolving a slug first would be two
 *  round trips to answer one question. Same columns, same ordering, so the sales blocks cannot see
 *  a different Journey than the Journey page does. */
export async function getPlanById(
  planId: string,
  options?: { requireItemsRead: boolean },
): Promise<{ plan: JourneyPlan; items: JourneyPlanItem[] } | null> {
  const { data: planRow } = await db().from('journey_plans').select(PLAN_COLS).eq('id', planId).maybeSingle()
  const plan = (planRow ?? null) as JourneyPlan | null
  if (!plan) return null
  const { data: itemRows, error } = await db()
    .from('journey_plan_items')
    .select(ITEM_COLS)
    .eq('plan_id', plan.id)
    .order('sort_order', { ascending: true })
  if (options?.requireItemsRead && (error || !itemRows)) return null
  return { plan, items: (itemRows ?? []) as unknown as JourneyPlanItem[] }
}

/** The author of a plan (for ownership checks in server actions). */
export async function planAuthorId(planId: string): Promise<string | null> {
  const { data } = await db().from('journey_plans').select('author_id').eq('id', planId).maybeSingle()
  return (data as { author_id: string | null } | null)?.author_id ?? null
}

/** The owning Space id of a plan (the tenancy axis), or null. Used by the team-authoring gate
 *  (canEditJourney) and the reassign-owner control. space_id is untyped (ADR-246). */
export async function planSpaceId(planId: string): Promise<string | null> {
  const { data } = await db().from('journey_plans').select('space_id').eq('id', planId).maybeSingle()
  return (data as { space_id: string | null } | null)?.space_id ?? null
}

/** Reassign the owning Space of a Journey (the tenancy axis): the root space id for a personal
 *  Journey, or a Space id to hand it to that Space's page + manager. Caller enforces authz (the
 *  author for a pull-to-personal, an operator of the target Space to hand it over). space_id is
 *  reached untyped (ADR-246). */
export async function setPlanSpace(planId: string, spaceId: string): Promise<JourneyWriteResult> {
  // JRN-008: a member-tier gate (space_tier_id) names a tier of the OLD Space, which no member of
  // the new owner can ever hold, so it would lock everyone but the author out. It is cleared on a
  // move; the new owner sets their own tier if they want one.
  const { error } = await db()
    .from('journey_plans')
    .update({ space_id: spaceId, space_tier_id: null, ...touch() } as never)
    .eq('id', planId)
  return error ? writeFailed('setPlanSpace', planId, error) : WRITE_OK
}

export interface PlanAuthor {
  handle: string
  displayName: string
  avatarUrl: string | null
}

/** The author's public profile (handle · name · avatar) for the journey→author
 *  cross-link on the discovery/active page. Null when the plan has no author, or the
 *  author is inactive / has no handle to link to. Read-only. */
export async function getPlanAuthor(authorId: string | null): Promise<PlanAuthor | null> {
  if (!authorId) return null
  const { data } = await db()
    .from('profiles')
    .select('handle, display_name, avatar_url')
    .eq('id', authorId)
    .eq('is_active', true)
    .maybeSingle()
  const p = data as { handle: string | null; display_name: string | null; avatar_url: string | null } | null
  if (!p?.handle) return null
  return { handle: p.handle, displayName: p.display_name ?? p.handle, avatarUrl: p.avatar_url }
}

/** Visibility, moderation status + author of a plan (for the adopt/fork access checks). */
export async function planMeta(planId: string): Promise<{ visibility: PlanVisibility; status: PlanStatus | null; author_id: string | null } | null> {
  const { data } = await db().from('journey_plans').select('visibility, status, author_id').eq('id', planId).maybeSingle()
  return (data as { visibility: PlanVisibility; status: PlanStatus | null; author_id: string | null } | null) ?? null
}

// --- Mutations (callers enforce: the author owns the plan) -----------------

export async function createPlan(input: {
  authorId: string
  title: string
  summary?: string | null
  emoji?: string | null
  accent?: string | null
  /** The owning Space (tenancy axis, Phase 0). Defaults to the root space when omitted, so
   *  existing single-tenant callers keep stamping journeys to root and behave as today. */
  spaceId?: string | null
  /** The Space Plan this Journey was produced from (`journey_plans.space_plan_id`, PROG-CAL8).
   *  Set on the INSERT rather than by a follow-up write: a Journey that exists without its
   *  back-link is a Journey nothing can trace to the Plan it came from, and a second write is a
   *  second thing that can fail silently. Null for every Journey built outside the Plan spine.
   *  The caller authorizes it — see resolveCreateContext in app/(main)/journeys/create-actions.ts,
   *  which reads the Plan through the caller's own session so RLS decides. */
  spacePlanId?: string | null
}): Promise<JourneyPlan | null> {
  // Stamp the owning Space (defaults to root via loadRootSpaceId). space_id is newer than the
  // generated DB types — set it on the insert payload via an untyped cast (ADR-246); omit when
  // the root row is missing (the backfill sweeps the NULL to root).
  const spaceId = input.spaceId ?? (await loadRootSpaceId())
  const { data } = await db()
    .from('journey_plans')
    .insert({
      slug: slugify(input.title),
      title: input.title.trim(),
      summary: input.summary?.trim() || null,
      emoji: input.emoji?.trim() || null,
      accent: input.accent?.trim() || null,
      author_id: input.authorId,
      visibility: 'private',
      ...(spaceId ? { space_id: spaceId } : {}),
      ...(input.spacePlanId ? { space_plan_id: input.spacePlanId } : {}),
    } as never)
    .select(PLAN_COLS)
    .maybeSingle()
  return (data as JourneyPlan | null) ?? null
}

/**
 * Journeys (journey_plans) that BELONG TO a space (tenancy axis, Phase 0 / ENTITY-SPACES §4.3),
 * newest first. Defaults to the root space (so a caller that passes no spaceId reads the root's
 * journeys, the canary). Filtered by space_id so a journey in space A can never resolve for
 * space B — the by-space read the Phase 1 profile's `entity-journeys` module uses. Journeys another
 * Space ACCEPTED-shared to this one (journey_plan_space_shares, co-hosting) are merged in unless the
 * caller passes includeShared: false; their own visibility is re-gated, so a private one never shows.
 * FAIL-SAFE:
 * [] on any error / missing tenant. space_id is reached with an untyped handle (ADR-246).
 */
export async function listJourneyPlansForSpace(
  spaceId?: string | null,
  limit = 50,
  opts?: { publishedOnly?: boolean; includeShared?: boolean },
): Promise<JourneyPlan[]> {
  const sid = spaceId ?? (await loadRootSpaceId())
  if (!sid) return []
  type Chain = {
    select: (cols: string) => Chain
    eq: (col: string, val: string) => Chain
    neq: (col: string, val: string) => Chain
    in: (col: string, vals: string[]) => Chain
    order: (col: string, o: { ascending: boolean }) => Chain
    limit: (n: number) => Promise<{ data: unknown; error: unknown }>
  }
  let owned: JourneyPlan[]
  try {
    let q = (db().from('journey_plans') as unknown as Chain).select(PLAN_COLS).eq('space_id', sid)
    // The PUBLIC profile block passes publishedOnly so private drafts stay in the owner's manager only.
    // Published = visibility past 'private' (unlisted = live to the space; public = library).
    if (opts?.publishedOnly) q = q.neq('visibility', 'private')
    const { data, error } = await q.order('created_at', { ascending: false }).limit(limit)
    if (error) return []
    owned = (data as JourneyPlan[] | null) ?? []
  } catch {
    return []
  }

  // Co-hosted Journeys (journey_plan_space_shares, accepted only). The owner's manager opts out with
  // includeShared: false, because it lists Journeys this Space builds and edits. A share is necessary,
  // never sufficient: the shared Journey's OWN visibility is re-applied here, and a private Journey
  // never surfaces through a share even for a caller that did not ask for publishedOnly.
  // FAIL-SAFE: a failed share read returns only this Space's own Journeys.
  if (opts?.includeShared === false) return owned
  const listings=await acceptedCrossListingSubjects('journey',sid) as unknown as JourneyPlan[]
  owned=mergeOwnedAndSharedPlans(owned,listings,limit)
  const sharedIds = (await acceptedSharePlanIds(sid)).filter(id=>!owned.some(p=>p.id===id))
  if (sharedIds.length === 0) return owned
  try {
    const shared:JourneyPlan[]=[]
    for(let offset=0;offset<sharedIds.length;offset+=200){
      const {data,error}=await (db().from('journey_plans') as unknown as Chain)
        .select(PLAN_COLS).in('id',sharedIds.slice(offset,offset+200))
        .neq('visibility','private').order('created_at',{ascending:false}).order('id',{ascending:true}).limit(limit)
      if(error)return owned
      shared.push(...((data as JourneyPlan[]|null) ?? []))
    }
    return mergeOwnedAndSharedPlans(owned,shared,limit)
  } catch {
    return owned
  }
}

/** Ids of the Journeys ACCEPTED-shared to a co-host Space (journey_plan_space_shares). The table is
 *  newer than the generated DB types, so it rides the untyped handle (ADR-246). FAIL-SAFE: []. */
async function acceptedSharePlanIds(spaceId: string): Promise<string[]> {
  try {
    const ids:string[]=[]
    for(let offset=0;;offset+=500){
      const {data,error}=await db().from('journey_plan_space_shares').select('plan_id')
        .eq('space_id',spaceId).eq('status','accepted').order('id',{ascending:true}).range(offset,offset+499)
      if(error)return []
      const rows=(data ?? []) as Array<{plan_id:string}>
      ids.push(...rows.map(row=>row.plan_id))
      if(rows.length<500)return [...new Set(ids)]
    }
  } catch {
    return []
  }
}

/**
 * The Spaces co-hosting a Journey, for the "Co-hosted with" credit on the public Journey page.
 * ACCEPTED shares only, active non-private Spaces only, oldest acceptance first (coHostSpacesFromRows).
 * A credit, never a capability: nothing here enters getJourneyCapabilities. FAIL-SAFE: [].
 */
export async function listJourneyCoHostSpaces(
  planId: string,
  homeSpaceId: string | null,
): Promise<JourneyCoHostSpace[]> {
  if (!planId) return []
  try {
    const client = db()
    const { data, error } = await client
      .from('journey_plan_space_shares')
      .select('space_id, status')
      .eq('plan_id', planId)
      .eq('status', 'accepted')
      .order('created_at', { ascending: true })
    if (error) return []
    const shares = (data ?? []) as JourneyShareRow[]
    if (shares.length === 0) return []
    const { data: spaces } = await client
      .from('spaces')
      .select('id, slug, name, brand_name, status, visibility')
      .in('id', [...new Set(shares.map((s) => s.space_id))])
    return coHostSpacesFromRows(shares, (spaces ?? []) as CoHostSpaceRow[], homeSpaceId)
  } catch {
    return []
  }
}

/** Add a practice to a plan (snapshotting its Pillar). Appends at the end. */
export async function addItem(input: {
  planId: string
  practiceId: string
  domainId?: string | null
  note?: string | null
  cadence?: string | null
}): Promise<JourneyWriteResult> {
  const client = db()
  const { data: last } = await client
    .from('journey_plan_items')
    .select('sort_order')
    .eq('plan_id', input.planId)
    .order('sort_order', { ascending: false })
    .limit(1)
    .maybeSingle()
  const nextOrder = ((last as { sort_order: number } | null)?.sort_order ?? -1) + 1

  const { error } = await client.from('journey_plan_items').upsert(
    {
      plan_id: input.planId,
      practice_id: input.practiceId,
      domain_id: input.domainId ?? null,
      note: input.note?.trim() || null,
      cadence: input.cadence?.trim() || null,
      sort_order: nextOrder,
    },
    { onConflict: 'plan_id,practice_id' },
  )
  if (error) return writeFailed('addItem', input.planId, error)
  await touchPlan(client, input.planId)
  return WRITE_OK
}

/** Update a single item's per-journey controls (note, cadence override). */
export async function updateItem(
  planId: string,
  practiceId: string,
  patch: { note?: string | null; cadence?: string | null },
): Promise<JourneyWriteResult> {
  const client = db()
  const update: Record<string, unknown> = {}
  if ('note' in patch && patch.note !== undefined) update.note = patch.note?.trim() || null
  if ('cadence' in patch && patch.cadence !== undefined) update.cadence = patch.cadence?.trim() || null
  if (Object.keys(update).length === 0) return WRITE_OK
  const { error } = await client
    .from('journey_plan_items')
    .update(update)
    .eq('plan_id', planId)
    .eq('practice_id', practiceId)
  if (error) return writeFailed('updateItem', planId, error)
  await touchPlan(client, planId)
  return WRITE_OK
}

/** Set a plan's review status (draft/pending/approved/rejected). Caller enforces authz. */
export async function setPlanStatus(planId: string, status: PlanStatus): Promise<JourneyWriteResult> {
  const { error } = await db().from('journey_plans').update({ status, ...touch() }).eq('id', planId)
  return error ? writeFailed('setPlanStatus', planId, error) : WRITE_OK
}

/** Flag a plan official + link it to a Quest. Promoting a plan to official also approves
 *  it — an official Journey is, by definition, blessed, and the member-facing Quest/season
 *  surfaces gate only on `official`, so a still-`pending` (or `draft`) plan would otherwise
 *  go live yet linger in the curation review queue. Un-officializing leaves status untouched.
 *  Guide/Mentor / curator only — caller enforces. */
export async function setPlanOfficial(
  planId: string,
  opts: { official: boolean; questId?: string | null },
): Promise<JourneyWriteResult> {
  const update: Record<string, unknown> = { official: opts.official }
  if (opts.questId !== undefined) update.quest_id = opts.questId || null
  if (opts.official) update.status = 'approved'
  const { error } = await db().from('journey_plans').update({ ...update, ...touch() }).eq('id', planId)
  return error ? writeFailed('setPlanOfficial', planId, error) : WRITE_OK
}

/** ISO-date guard for the Quest play-window. Accepts a yyyy-mm-dd (the date input's
 *  value) or any Date.parse-able string; returns a normalized yyyy-mm-dd, or null for
 *  empty/unparseable input (so clearing a field stores null = always open). */
function normalizeWindowDate(value: string | null | undefined): string | null {
  const t = (value ?? '').trim()
  if (!t) return null
  const ms = Date.parse(t)
  return Number.isNaN(ms) ? null : new Date(ms).toISOString().slice(0, 10)
}

/**
 * Set a Journey's Quest play-window (the ~4-week span that sequences a season's
 * Journeys). Either bound may be null (always-open / no-close). Normalizes to a
 * yyyy-mm-dd date; if both are present and end < start, the end is dropped rather
 * than stored inverted. Guide/Mentor only — caller enforces authz (same gate as
 * setPlanOfficial, since the window is a Quest-Journey concern).
 */
export async function setPlanWindow(
  planId: string,
  opts: { startsAt?: string | null; endsAt?: string | null },
): Promise<JourneyWriteResult> {
  const update: Record<string, unknown> = {}
  let start: string | null = null
  let hasStart = false
  if (opts.startsAt !== undefined) {
    start = normalizeWindowDate(opts.startsAt)
    update.window_starts_at = start
    hasStart = true
  }
  if (opts.endsAt !== undefined) {
    let end = normalizeWindowDate(opts.endsAt)
    // Never persist an inverted span. Compare against the start we're writing (or, if
    // start isn't in this patch, the value already on the row is the author's intent).
    if (end && hasStart && start && end < start) end = null
    update.window_ends_at = end
  }
  if (Object.keys(update).length === 0) return WRITE_OK
  const { error } = await db().from('journey_plans').update({ ...update, ...touch() }).eq('id', planId)
  return error ? writeFailed('setPlanWindow', planId, error) : WRITE_OK
}

/** Edit a plan's own fields (identity + intro). Caller enforces ownership. */
export async function updatePlan(
  planId: string,
  patch: {
    title?: string
    summary?: string | null
    intro?: string | null
    emoji?: string | null
    accent?: string | null
    coverImage?: string | null
    logoImage?: string | null
    headerOverlayStyle?: string | null
    headerOverlayColor?: string | null
    status?: PlanStatus
    completionGems?: number
    pageConfig?: PageWidgetConfig[] | null
    dripIntervalDays?: number
    certificateEnabled?: boolean
    ongoing?: boolean
    sequential?: boolean
  },
): Promise<JourneyWriteResult> {
  const update: Record<string, unknown> = {}
  // 🔴 SLUG RE-MINT (LIVE-202, ported from the fix LIVE-201 shipped on practices). `slugify` was
  // called at CREATE, FORK and DUPLICATE and nowhere else, so a journey's public URL was frozen at
  // the moment it was created — and a journey is created BEFORE it is named: the no-template path
  // of app/(main)/journeys/create-actions.ts stamps the literal title 'Untitled journey', which
  // slugs to `untitled-journey-<random>`. Naming it afterwards wrote the title and left the URL
  // alone. app/sitemap.ts advertises /discover/journeys/<slug> for every journey
  // `listPublicJourneys` returns, so a journey named after creation and then published was
  // permanently crawled under a placeholder URL — the same defect as LIVE-188, one entity over.
  //
  // Every clause is load-bearing, and they are the four LIVE-201 found the hard way:
  //   • only when a title is being written;
  //   • only when the new title yields a real root that is NOT the placeholder again, so re-saving
  //     a still-unnamed journey never churns its URL for nothing (checked first: it is free, and it
  //     keeps the common save off the extra read below);
  //   • only when the current slug is STILL the untitled placeholder — a slug that any real title
  //     ever earned, at create, fork or duplicate, is never touched;
  //   • only while the journey is still PRIVATE. A public journey keeps its URL: it is in the
  //     sitemap, and a silent slug change on an indexed page splits its crawl signal, so renaming a
  //     published journey stays a deliberate act (rename + a 308, exactly as LIVE-188 was handled).
  //     That is also why no redirect row is written here — a private journey's placeholder URL was
  //     never public, so there is nothing left resolving to it.
  if (patch.title !== undefined) {
    const nextTitle = patch.title.trim().slice(0, 120) || PLACEHOLDER_JOURNEY_TITLE
    update.title = nextTitle
    if (slugRoot(nextTitle) !== PLACEHOLDER_JOURNEY_ROOT) {
      const { data } = await db()
        .from('journey_plans')
        .select('slug, visibility')
        .eq('id', planId)
        .maybeSingle()
      const before = data as { slug: string | null; visibility: string | null } | null
      if (before?.visibility === 'private' && before.slug && PLACEHOLDER_JOURNEY_SLUG.test(before.slug)) {
        update.slug = slugify(nextTitle)
      }
    }
  }
  if (patch.summary !== undefined) update.summary = patch.summary?.trim().slice(0, 280) || null
  if (patch.intro !== undefined) update.intro = patch.intro?.trim().slice(0, 8000) || null
  if (patch.emoji !== undefined) update.emoji = patch.emoji?.trim().slice(0, 16) || null
  if (patch.accent !== undefined) update.accent = patch.accent?.trim().slice(0, 24) || null
  if (patch.coverImage !== undefined) update.cover_image = patch.coverImage?.trim().slice(0, 500) || null
  if (patch.logoImage !== undefined) update.logo_image = patch.logoImage?.trim().slice(0, 500) || null
  // Header overlay: style is one of none/shadow/fade (else dropped to null = surface default); color is
  // STRICTLY a hex value (it renders into a CSS color-mix on the public header — no arbitrary strings).
  if (patch.headerOverlayStyle !== undefined) {
    const s = patch.headerOverlayStyle
    update.header_overlay_style = s === 'shadow' || s === 'fade' || s === 'none' ? s : null
  }
  if (patch.headerOverlayColor !== undefined) {
    const c = (patch.headerOverlayColor ?? '').trim()
    update.header_overlay_color = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(c) ? c : null
  }
  // Page layout + review status (ADR-197). Clamped to their schema bounds.
  if (patch.status !== undefined) update.status = patch.status
  if (patch.completionGems !== undefined)
    update.completion_gems = Math.min(100, Math.max(0, Math.round(patch.completionGems)))
  if (patch.pageConfig !== undefined) update.page_config = patch.pageConfig
  // Delivery (ADR-252): weekly-ish phase drip + completion certificate.
  if (patch.dripIntervalDays !== undefined)
    update.drip_interval_days = Math.min(30, Math.max(1, Math.round(patch.dripIntervalDays)))
  if (patch.certificateEnabled !== undefined) update.certificate_enabled = patch.certificateEnabled
  if (patch.ongoing !== undefined) update.ongoing = patch.ongoing
  if (patch.sequential !== undefined) update.sequential = patch.sequential
  if (Object.keys(update).length === 0) return WRITE_OK
  const { error } = await db().from('journey_plans').update({ ...update, ...touch() }).eq('id', planId)
  if (error) return writeFailed('updatePlan', planId, error)

  // ── THE PRODUCT SNAPSHOT GETS AN INVALIDATOR (ADR-1398 §3, LIVE-390) ──────────────────────────
  //
  // 🔴 WHY A SYNC AND NOT A DERIVE. `setJourneyPriceAction` copies the Journey's title, summary and
  // cover into `commerce_products` when a price is set, and nothing refreshed them: rename the
  // Journey and `/market/<id>`'s h1, its META DESCRIPTION, its og image, its Product JSON-LD, the
  // Market grid card and the client-side search text all kept the old words. That is not a stale
  // card, it is stale search results.
  //
  // The obvious fix is to derive on read, and it is the wrong one HERE: the grid card renders from
  // `commerce_products` alone so a card can paint without a join (ADR-1398 §3), and `MarketItem`
  // includes ticket projections that have no product row at all. Deriving would put a Journey
  // dependency in the generic catalog reader. So the snapshot stays, and gains the one thing it
  // lacked: something that invalidates it. This is the ONLY writer of those three columns, so the
  // copy can no longer go stale — a cache with exactly one invalidator, not the "snapshot with a
  // re-sync button somebody has to notice" that ADR-1398 rejected.
  //
  // ⚠️ FAIL-SOFT AND LAST. The Journey write has already succeeded; a product row that does not
  // exist (a free Journey), or a failed mirror, must never turn a successful rename into an error.
  // The partial unique index means this touches at most one row.
  const mirror: Record<string, unknown> = {}
  if (update.title !== undefined) mirror.title = update.title
  if (update.summary !== undefined) mirror.description = update.summary
  if (update.cover_image !== undefined) mirror.images = update.cover_image ? [update.cover_image] : []
  if (Object.keys(mirror).length > 0) {
    const { error: mirrorErr } = await db()
      .from('commerce_products')
      .update(mirror)
      .eq('journey_plan_id', planId)
      .eq('status', 'active')
    if (mirrorErr) {
      console.error('[journeys] could not refresh the product snapshot', { planId, error: mirrorErr.message })
    }
  }
  return WRITE_OK
}

export async function removeItem(planId: string, practiceId: string): Promise<JourneyWriteResult> {
  const client = db()
  const { error } = await client
    .from('journey_plan_items')
    .delete()
    .eq('plan_id', planId)
    .eq('practice_id', practiceId)
  if (error) return writeFailed('removeItem', planId, error)
  await touchPlan(client, planId)
  return WRITE_OK
}

// --- Lesson/section blocks (ADR-244) — keyed by item id, not practice ---------
// Non-practice blocks (a lesson, a reading, a section header) carry no practice, so
// they're addressed by their row id. v1 appends them at the end (sort_order = max+1). Ordering
// is one sort_order over practices and blocks alike: the builder's arrows and drag write it through
// moveBlockAction / reorderBlocksAction (app/(main)/journeys/[slug]/edit/actions.ts) on the lane math
// in lib/journeys/block-order.ts, and the player reads it interleaved (LIVE-689, ADR-1681).

/** Append a non-practice block (lesson/section/resource/check). Returns its id. */
export async function addBlock(
  planId: string,
  input: { blockType: Exclude<BlockType, 'practice'>; title?: string | null; body?: string | null },
): Promise<string | null> {
  const client = db()
  const { data: last } = await client
    .from('journey_plan_items')
    .select('sort_order')
    .eq('plan_id', planId)
    .order('sort_order', { ascending: false })
    .limit(1)
    .maybeSingle()
  const nextOrder = ((last as { sort_order: number } | null)?.sort_order ?? -1) + 1
  const { data, error } = await client
    .from('journey_plan_items')
    .insert({
      plan_id: planId,
      block_type: input.blockType,
      title: input.title?.trim() || null,
      body: input.body?.trim() || null,
      sort_order: nextOrder,
    })
    .select('id')
    .single()
  if (error) {
    writeFailed('addBlock', planId, error)
    return null
  }
  await touchPlan(client, planId)
  return (data as { id: string } | null)?.id ?? null
}

/** Edit a block's title/body. */
export async function updateBlock(
  itemId: string,
  patch: { title?: string | null; body?: string | null },
): Promise<JourneyWriteResult> {
  const client = db()
  const update: Record<string, unknown> = {}
  if (patch.title !== undefined) update.title = patch.title?.trim() || null
  if (patch.body !== undefined) update.body = patch.body?.trim() || null
  if (Object.keys(update).length === 0) return WRITE_OK
  const { error } = await client.from('journey_plan_items').update(update).eq('id', itemId)
  return error ? writeFailed('updateBlock', itemId, error) : WRITE_OK
}

/** Delete a block by id. */
export async function removeBlock(itemId: string): Promise<JourneyWriteResult> {
  const { error } = await db().from('journey_plan_items').delete().eq('id', itemId)
  return error ? writeFailed('removeBlock', itemId, error) : WRITE_OK
}

/** Make a plan visible in the open library (first publish stamps published_at). */
export async function publishPlan(
  planId: string,
): Promise<{ ok: true; official: boolean } | { ok: false; error: string }> {
  const client = db()
  const { data: existing, error: readError } = await client
    .from('journey_plans')
    .select('published_at, author_id, official')
    .eq('id', planId)
    .maybeSingle()
  if (readError) return writeFailed('publishPlan.read', planId, readError)
  if (typeof existing?.official !== 'boolean') return { ok: false, error: JOURNEY_WRITE_FAILED }
  const firstPublish = !existing.published_at
  // Never republish a member Journey with a previous edition's rank, even if starting
  // the new review fails. Official season Journeys have their own rank policy.
  const { data, error } = await client
    .from('journey_plans')
    .update({
      visibility: 'public',
      ...(!existing.official ? { ranked_eligible: false, vera_review: pendingRankReview() } : {}),
      ...(firstPublish ? { published_at: new Date().toISOString() } : {}),
      ...touch(),
    })
    .eq('id', planId)
    .eq('official', existing.official)
    .select('id')
    .maybeSingle()
  if (error) return writeFailed('publishPlan', planId, error)
  if (data?.id !== planId) return { ok: false, error: JOURNEY_WRITE_FAILED }

  // Creation token (Rewards Economy v3, ADR-305): the small Gem token on FIRST publish
  // only (firstPublish = published_at was previously null). Idempotent + best-effort: keyed
  // by asset id, so it never double-pays and never blocks the publish.
  if (firstPublish && existing.author_id) {
    try {
      const { awardCreationToken } = await import('@/lib/rewards/creation')
      await awardCreationToken(existing.author_id, 'journey', planId)
    } catch {
      // a reward failure must never block publishing
    }
  }
  return { ok: true, official: existing.official }
}

export async function setPlanVisibility(planId: string, visibility: PlanVisibility): Promise<JourneyWriteResult> {
  const { error } = await db().from('journey_plans').update({ visibility, ...touch() }).eq('id', planId)
  return error ? writeFailed('setPlanVisibility', planId, error) : WRITE_OK
}

// --- Vera quality gate (the Quest's "Gate + coach", ADR-Quest) -------------
// Publishing is open; ranked eligibility is gated. These writes go through the
// service-role admin client ONLY (a member can never self-approve): the review runs
// server-side and `ranked_eligible` is set from Vera's verdict, never from client input.

/** The shape of a stored Vera review, persisted on journey_plans.vera_review. */
export interface StoredVeraReview {
  status: 'approved' | 'rejected' | 'pending'
  score: number
  feedback: string[]
  reviewedAt: string
}

function pendingRankReview() {
  return { status: 'pending', score: 0, feedback: [], reviewedAt: '' }
}

type ReviewTicket = { requestId: string; revision: string }

/** Retire the previous verdict BEFORE the slow call. If the call fails or the author
 *  loses access, the member Journey stays unranked. A unique ticket distinguishes
 *  overlapping submissions even when both start in the same millisecond. */
export async function beginVeraReview(planId: string): Promise<ReviewTicket | null> {
  const requestId = crypto.randomUUID()
  const { data, error } = await db()
    .from('journey_plans')
    .update({ vera_review: { ...pendingRankReview(), requestId }, ranked_eligible: false, ...touch() })
    .eq('id', planId)
    .eq('official', false)
    .eq('visibility', 'public')
    .in('status', ['approved', 'pending'])
    .select('id, updated_at, vera_review, ranked_eligible')
    .maybeSingle()
  if (error || data?.id !== planId || !data.updated_at || data.ranked_eligible !== false ||
    data.vera_review?.requestId !== requestId) return null
  return { requestId, revision: data.updated_at }
}

/** Compare and set on the same public member Journey and review attempt. Supabase
 *  updates matching zero rows do not return an error, so require the written row. */
export async function applyVeraReview(
  planId: string,
  review: StoredVeraReview,
  ticket: ReviewTicket,
): Promise<JourneyWriteResult> {
  const { data, error } = await db()
    .from('journey_plans')
    .update({
      vera_review: review as unknown as Record<string, unknown>,
      ranked_eligible: review.status === 'approved',
      ...touch(),
    })
    .eq('id', planId)
    .eq('official', false)
    .eq('visibility', 'public')
    .in('status', ['approved', 'pending'])
    .eq('updated_at', ticket.revision)
    .eq('vera_review->>requestId', ticket.requestId)
    .select('id, ranked_eligible, vera_review')
    .maybeSingle()
  if (error) return writeFailed('applyVeraReview', planId, error)
  if (data?.id !== planId || data.vera_review?.status !== review.status ||
    data.vera_review?.reviewedAt !== review.reviewedAt ||
    data.ranked_eligible !== (review.status === 'approved')) return { ok: false, error: JOURNEY_WRITE_FAILED }
  return WRITE_OK
}

/** Read a Journey's last stored Vera review (for re-rendering the coaching). Null if none. */
export async function getVeraReview(planId: string): Promise<StoredVeraReview | null> {
  const { data } = await db().from('journey_plans').select('vera_review, ranked_eligible')
    .eq('id', planId).eq('official', false).eq('visibility', 'public').in('status', ['pending', 'approved']).maybeSingle()
  const raw = (data as { vera_review: unknown } | null)?.vera_review
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const status = r.status === 'approved' || r.status === 'rejected' || r.status === 'pending' ? r.status : null
  if (!status || (status === 'approved' && data?.ranked_eligible !== true)) return null
  return {
    status,
    score: typeof r.score === 'number' ? r.score : 0,
    feedback: Array.isArray(r.feedback) ? r.feedback.filter((s): s is string => typeof s === 'string') : [],
    reviewedAt: typeof r.reviewedAt === 'string' ? r.reviewedAt : '',
  }
}

// --- Adopt / fork (acting on a community journey) --------------------------

/** How many members are currently ON this Journey (active adoptions), optionally
 *  excluding one profile (e.g. the author's own adoption) so the count reflects
 *  OTHER people. Powers the unpublish "N members are on this Journey" warning. */
export async function countActiveAdopters(planId: string, excludeProfileId?: string): Promise<number> {
  let query = db()
    .from('journey_plan_adoptions')
    .select('id', { count: 'exact', head: true })
    .eq('plan_id', planId)
    .eq('active', true)
  if (excludeProfileId) query = query.neq('profile_id', excludeProfileId)
  const { count } = await query
  return count ?? 0
}

/** Is this plan currently adopted by the member? */
export async function isPlanAdopted(profileId: string, planId: string): Promise<boolean> {
  const { data } = await db()
    .from('journey_plan_adoptions')
    .select('active')
    .eq('plan_id', planId)
    .eq('profile_id', profileId)
    .maybeSingle()
  return !!(data as { active: boolean } | null)?.active
}

/** Does this person hold a seat (a journey_enrollments row, solo or in a Run) in this Journey?
 *  The lesson door asks this for a TEAM ONBOARDING TRACK only (lib/journeys/entry-door.ts), where
 *  the seat is the assignment and no access record is written. false on a failed read. */
export async function holdsJourneySeat(profileId: string, planId: string): Promise<boolean> {
  const { data, error } = await db().from('journey_enrollments').select('id').eq('plan_id', planId).eq('profile_id', profileId).limit(1)
  return !error && ((data as unknown[] | null) ?? []).length > 0
}

/** The distinct practice ids a plan's block tree carries (phase/module blocks are null). */
async function listPlanPracticeIds(planId: string): Promise<string[]> {
  const { data: itemRows } = await db().from('journey_plan_items').select('practice_id, required, settings').eq('plan_id', planId)
  return [
    ...new Set(
      ((itemRows as Array<Pick<BlockRowWithSettings, 'practice_id' | 'required' | 'settings'>> | null) ?? [])
        .filter(automaticallyAdoptsPractice)
        .map((r) => r.practice_id)
        .filter((id): id is string => !!id),
    ),
  ]
}

/** A member's existing SOLO enrollment start for a plan, or null (fresh enroll). Local twin of
 *  lib/journeys/runs.getSoloEnrollmentStart — inlined because runs.ts imports THIS module, so
 *  importing it back would cycle. */
async function getSoloAnchorStart(profileId: string, planId: string, strict = false): Promise<Date | null> {
  const { data, error } = await db()
    .from('journey_enrollments')
    .select('started_at')
    .eq('profile_id', profileId)
    .eq('plan_id', planId)
    .is('run_id', null)
    .maybeSingle()
  if (error && strict) throw error
  const started = (data as { started_at: string | null } | null)?.started_at
  return started ? new Date(started) : null
}

/** The ENROLL-TIME target set (ADR-920 Phase 2): the current leg's practices union the
 *  Anchor(s), never the whole journey. `anchorStart` = the Run's start for cohort enrollment,
 *  or "now" for a fresh solo enroll (week 1). Falls back to every practice when the plan has
 *  no phases (a flat legacy plan). */
async function planEnrollTargetIds(planId: string, anchorStart: Date | null, strict = false): Promise<string[]> {
  try {
    const { data: items, error: itemsError } = await db()
      .from('journey_plan_items')
      .select('id, parent_id, block_type, sort_order, title, required, est_minutes, practice_id, settings')
      .eq('plan_id', planId)
    if (itemsError && strict) throw itemsError
    const blocks = ((items ?? []) as Record<string, unknown>[]).map((r) => ({
      id: String(r.id),
      parent_id: (r.parent_id as string) ?? null,
      block_type: (r.block_type as string) ?? 'practice',
      sort_order: Number(r.sort_order ?? 0),
      title: (r.title as string) ?? null,
      required: (r.required as boolean) ?? true,
      est_minutes: (r.est_minutes as number) ?? null,
      practice_id: (r.practice_id as string) || null,
      settings: (r.settings as BlockRowWithSettings['settings']) ?? null,
    }))
    const { data: planRow, error: planError } = await db()
      .from('journey_plans')
      .select('drip_interval_days')
      .eq('id', planId)
      .maybeSingle()
    if (planError && strict) throw planError
    if (!planRow && strict) throw new Error('Journey no longer exists')
    const drip = Number((planRow as { drip_interval_days: number | null } | null)?.drip_interval_days ?? 7)
    const targets = computeLegTargets(blocks, anchorStart, drip)
    if (targets.weeks > 0) return targets.targetIds
    if (strict) return [...new Set(blocks.filter(automaticallyAdoptsPractice).map((block) => block.practice_id).filter((id): id is string => !!id))]
    return listPlanPracticeIds(planId)
  } catch (error) {
    if (strict) throw error
    return listPlanPracticeIds(planId)
  }
}

/** Adopt a plan's practices + activate journey_plan_adoptions for COHORT Run members, in bulk.
 *  The lean twin of adoptPlan for host-initiated enrollment (startRun/enrollInRun): the members'
 *  journey_enrollments rows (run_id set) are written by the Run path, so no solo enrollment here.
 *  Deliberately NO adopt_count bump, NO validated-creation reward, and NO activation tracking —
 *  auto-enrolling a Circle must never pay the plan's creator per head or mint activation/referral
 *  signals for members who did nothing themselves (a host with a big Circle would be a farm).
 *  Without this, a Run member had no adopted practices and no current-leg row at all (the
 *  getCurrentLeg reader keys on journey_plan_adoptions), so the flagship cohort path showed
 *  nothing in On Air. Bulk (3-4 queries for a whole cohort); idempotent; never throws. */
export async function adoptPlanForRunMembers(
  profileIds: string[],
  planId: string,
  /** The Run's drip anchor (started_at); omitted = now (a Run starting today = week 1). */
  runStartedAt?: Date | null,
): Promise<void> {
  if (!profileIds.length) return
  try {
    const client = db()
    // Phase-scoped (ADR-920 Phase 2): the current leg union the Anchor(s), never the whole
    // journey. A mid-flight joiner (enrollInRun) gets the week the Run is actually on.
    const practiceIds = await planEnrollTargetIds(planId, runStartedAt ?? new Date())
    await adoptPracticesForJourney(profileIds, practiceIds, planId)
    // journey_plan_adoptions in one upsert: unique (plan_id, profile_id) re-activates cleanly.
    await client.from('journey_plan_adoptions').upsert(
      profileIds.map((pid) => ({ plan_id: planId, profile_id: pid, active: true })),
      { onConflict: 'plan_id,profile_id' },
    )
  } catch {
    // adoption is repairable later (re-enroll / adopt by hand); the Run itself stands
  }
}

/** Leave a Journey: deactivate the member's journey_plan_adoptions row (so the current-leg
 *  reader stops surfacing its practices in On Air) and remove their UNFINISHED enrollments on
 *  the plan (solo and Run alike — completed enrollments stay, they are history). Does NOT touch
 *  member_practices: what the member adopted stays theirs to keep or drop by hand (Phase 2 of
 *  the adoption-lifecycle plan retires journey-sourced rows properly). Idempotent; never throws. */
export async function leavePlan(profileId: string, planId: string): Promise<void> {
  const client = db()
  try {
    await client
      .from('journey_plan_adoptions')
      .update({ active: false })
      .eq('plan_id', planId)
      .eq('profile_id', profileId)
    await client
      .from('journey_enrollments')
      .delete()
      .eq('plan_id', planId)
      .eq('profile_id', profileId)
      .is('completed_at', null)
    // The journey's OWN practice rows retire with it (reason 'dropped'); the member's
    // self-adopted rows are untouched (ADR-920 Phase 2).
    await retireJourneyPracticeRows(profileId, planId, 'dropped')
  } catch {
    // leaving is best-effort; a partial leave is re-runnable
  }
}

/** RESTORED ACCESS KEEPS ITS FIRST START. A refund removes the member's unfinished seat
 *  (revoke_refunded_commerce_journeys) and a later paid order makes a new one
 *  (grant_paid_commerce_journey), whose started_at is the restore time. Every reader counts a solo
 *  learner's weeks from that column (the Course, the check-off action, the Library, the unlock
 *  notices), so weeks the member had reached closed again until the calendar caught up.
 *
 *  The access record is never deleted, only switched off and on, so its adopted_at is still the day
 *  the member first held this Journey. When THIS order made the seat and the access record is older
 *  than the seat, the seat's start goes back to that day. Nothing else is touched: a seat with no
 *  order or another order's seat (a free start, or a start-again after the member left by choice)
 *  stays as it is, and so does a first purchase, where the two times are the same.
 *
 *  Safe to repeat: a second delivery finds the start already back and writes nothing. A failure
 *  throws, like the grant beside it, so fulfilment retries and the retry repairs it. */
async function keepFirstStartOnRestoredSeat(client: SupabaseClient, profileId: string, planId: string, orderId: string): Promise<void> {
  const [seatRead, accessRead] = await Promise.all([
    client.from('journey_enrollments').select('started_at, order_id').eq('profile_id', profileId).eq('plan_id', planId).is('run_id', null).maybeSingle(),
    client.from('journey_plan_adoptions').select('adopted_at').eq('plan_id', planId).eq('profile_id', profileId).maybeSingle(),
  ])
  if (seatRead.error) throw seatRead.error
  if (accessRead.error) throw accessRead.error
  const seat = seatRead.data as { started_at: string | null; order_id: string | null } | null
  const firstStart = (accessRead.data as { adopted_at: string | null } | null)?.adopted_at ?? null
  if (!seat?.started_at || seat.order_id !== orderId || !firstStart) return
  if (!(Date.parse(firstStart) < Date.parse(seat.started_at))) return
  const { error } = await client
    .from('journey_enrollments')
    .update({ started_at: firstStart })
    .eq('profile_id', profileId)
    .eq('plan_id', planId)
    .is('run_id', null)
    .eq('order_id', orderId)
    .gt('started_at', firstStart)
  if (error) throw error
}

/** Adopt a community journey: its practices flow into the member's own
 *  member_practices (the free loop, via adoptPractice), and we record the
 *  adoption (incrementing adopt_count on first adoption only). */
export async function adoptPlan(profileId: string, planId: string, opts?: { strict?: boolean; paidOrderId?: string }): Promise<void> {
  if (opts?.paidOrderId) opts = { ...opts, strict: true }
  const client = db()
  // Phase-scoped, journey-sourced adoption (ADR-920 Phase 2): the current leg union the
  // Anchor(s), never the whole journey (a fresh solo enroll anchors at now = week 1; a
  // re-adopt mid-drip gets the week the member is actually on via their enrollment start).
  // Bulk, labeled source='journey', never clobbering an active self-adoption's term.
  const soloStart = await getSoloAnchorStart(profileId, planId, opts?.strict)
  const practiceIds = await planEnrollTargetIds(planId, soloStart ?? new Date(), opts?.strict)
  await adoptPracticesForJourney([profileId], practiceIds, planId, opts)

  if (opts?.paidOrderId) {
    const paidClient = client as unknown as { rpc: (name: string, args: Record<string, unknown>) => Promise<{ data: { state: string; new_adoption?: boolean } | null; error: { message: string } | null }> }
    const { data, error } = await paidClient.rpc('grant_paid_commerce_journey', {
      _order: opts.paidOrderId, _plan: planId, _profile: profileId,
    })
    if (error) throw error
    if (data?.state !== 'granted') throw new Error('Paid Journey grant was refused')
    await keepFirstStartOnRestoredSeat(client, profileId, planId, opts.paidOrderId)
    if (data.new_adoption) await noticeFreshPlanAdoption(client, profileId, planId)
    return
  }

  // Ensure a SOLO enrollment (journey_enrollments, run_id null) exists for this adoption. journey_plan_adoptions
  // (written below) is kept for the surfaces that still read it (content-signals, coop-pulse, the prompt cron,
  // the demo engine), but the v2 progress reader (getMemberJourneyProgress), the daily next-step cron
  // (listEnrolledMemberIds), and the solo drip anchor (getSoloEnrollmentStart) all read journey_enrollments.
  // Without this row an adopted (non-cohort) Journey is invisible to progress + nudges and its phase-drip
  // never locks (ADR-252 backfilled existing adoptions once, but the live adopt path never wrote it). Idempotent
  // via the solo unique index (profile_id, plan_id where run_id is null); best-effort so it never blocks adopt.
  try {
    const { data: existingEnroll, error: enrollmentReadError } = await client
      .from('journey_enrollments')
      .select('id')
      .eq('profile_id', profileId)
      .eq('plan_id', planId)
      .is('run_id', null)
      .maybeSingle()
    if (enrollmentReadError && opts?.strict) throw enrollmentReadError
    if (!existingEnroll) {
      const { error } = await client.from('journey_enrollments').insert({ profile_id: profileId, plan_id: planId })
      if (error && opts?.strict && error.code !== '23505') throw error
    }
  } catch (error) {
    if (opts?.strict) throw error
    // a solo-enrollment write must never block adopting the Journey
  }

  const { data: existingRow, error: adoptionReadError } = await client
    .from('journey_plan_adoptions')
    .select('id, active')
    .eq('plan_id', planId)
    .eq('profile_id', profileId)
    .maybeSingle()
  if (adoptionReadError && opts?.strict) throw adoptionReadError
  const existing = existingRow as { id: string; active: boolean } | null

  if (!existing) {
    const { error } = await client.from('journey_plan_adoptions').insert({ plan_id: planId, profile_id: profileId, active: true })
    if (error && opts?.strict) throw error
    await noticeFreshPlanAdoption(client, profileId, planId)
  } else if (!existing.active) {
    const { error } = await client.from('journey_plan_adoptions').update({ active: true }).eq('id', existing.id)
    if (error && opts?.strict) throw error
  }
}

// Count/reward remain the existing best-effort first-adoption side effects.
async function noticeFreshPlanAdoption(client: SupabaseClient, profileId: string, planId: string): Promise<void> {
  const { data: planRow } = await client.from('journey_plans').select('adopt_count, author_id').eq('id', planId).maybeSingle()
  const planMeta = planRow as { adopt_count: number; author_id: string | null } | null
  const count = planMeta?.adopt_count ?? 0
  await client.from('journey_plans').update({ adopt_count: count + 1 }).eq('id', planId)

  // Validated creation (Rewards Economy v3, ADR-305): adopting a Journey is the "use"
  // that validates it. The CREATOR (author_id, the beneficiary) is paid off the adopter's
  // (the actor's) FIRST adoption when the adopter is an established member. Idempotent
  // per asset + best-effort: never blocks the adopt. Only on a genuinely fresh adoption.
  if (planMeta?.author_id) {
    try {
      const { awardValidatedCreation } = await import('@/lib/rewards/creation')
      await awardValidatedCreation(planMeta.author_id, 'journey', planId, profileId)
    } catch {
      // a reward failure must never block adopting
    }
  }
}

type SrcItem = {
  id: string; practice_id: string | null; domain_id: string | null; sort_order: number | null
  note: string | null; cadence: string | null; block_type: string | null; parent_id: string | null
  title: string | null; body: string | null; media: unknown; settings: unknown; required: boolean | null; est_minutes: number | null
}

/** Deep-copy a plan's whole v2 block tree (phases -> modules -> lessons/practices/checks) from
 *  `srcPlanId` into `dstPlanId`, parents before children with every child's parent_id remapped to
 *  its new parent. Shared by forkPlan (public remix) and duplicatePlan (own copy) so the two can
 *  never drift again: until SCAN-727 the fork copied five practice-combo columns only, and every
 *  phase, module and lesson landed as a nameless top-level practice block with practice_id NULL.
 *
 *  `includeBodies: false` keeps the structure, titles, settings and practice links but drops each
 *  block's body and media, so a remix of a PRICED Journey cannot carry its paid content out from
 *  behind the paywall. Returns false when a row failed to insert (the caller treats the copy as
 *  broken), true when every source row landed. */
export async function copyItemTree(
  client: SupabaseClient,
  srcPlanId: string,
  dstPlanId: string,
  { includeBodies }: { includeBodies: boolean },
): Promise<boolean> {
  const { data: itemRows, error: readError } = await client
    .from('journey_plan_items')
    .select('id, practice_id, domain_id, sort_order, note, cadence, block_type, parent_id, title, body, media, settings, required, est_minutes')
    .eq('plan_id', srcPlanId)
    .order('sort_order', { ascending: true })
  if (readError) return false
  const items = (itemRows ?? []) as SrcItem[]

  // Iterative two-pass insert: a row goes in once its parent has a new id (or it has no parent),
  // so phases land before their lessons. Bounded passes guard against an orphaned parent_id.
  const idMap = new Map<string, string>()
  let remaining = items
  for (let pass = 0; pass < 8 && remaining.length; pass++) {
    const ready = remaining.filter((it) => !it.parent_id || idMap.has(it.parent_id))
    if (ready.length === 0) break
    for (const it of ready) {
      const { data: ins, error } = await client
        .from('journey_plan_items')
        .insert({
          plan_id: dstPlanId,
          practice_id: it.practice_id,
          domain_id: it.domain_id,
          sort_order: it.sort_order ?? 0,
          note: it.note,
          cadence: it.cadence,
          block_type: it.block_type ?? 'practice',
          parent_id: it.parent_id ? idMap.get(it.parent_id) ?? null : null,
          title: it.title,
          body: includeBodies ? it.body : null,
          media: includeBodies ? it.media : null,
          settings: it.settings,
          required: it.required ?? true,
          est_minutes: it.est_minutes,
        })
        .select('id')
        .maybeSingle()
      if (error || !ins) return false
      idMap.set(it.id, (ins as { id: string }).id)
    }
    remaining = remaining.filter((it) => !idMap.has(it.id))
  }
  return remaining.length === 0
}

/** Is this plan sold (an active commerce product) or tier-gated (space_tier_id)? A remix of such
 *  a plan keeps its structure but not its bodies (copyItemTree includeBodies=false). FAIL-SAFE
 *  towards paywalled: a read error withholds the bodies rather than leaking them. */
async function planIsPaywalled(client: SupabaseClient, planId: string, spaceTierId: string | null | undefined): Promise<boolean> {
  if (spaceTierId) return true
  const { count, error } = await client
    .from('commerce_products')
    .select('id', { count: 'exact', head: true })
    .eq('journey_plan_id', planId)
    .eq('status', 'active')
  if (error) return true
  return (count ?? 0) > 0
}

/** How this Journey may be remixed (lib/journeys/remix-policy.ts). House programs (Core Courses and
 *  Frequency's own Journeys, owner 2026-11-18) are never remixed; a paid Space Journey is closed
 *  unless its owner opened it; everything else is open. The house Space is read here rather than
 *  through lib/courses/library, which imports this module. FAIL-SAFE: planIsPaywalled reads a
 *  failed product lookup as paid, so an error closes remix rather than opening a paid Journey. */
export async function getPlanRemixMode(
  plan: Pick<JourneyPlan, 'id' | 'space_id' | 'official' | 'category' | 'space_tier_id'> & { remix_mode?: string | null },
  client: SupabaseClient = db(),
): Promise<RemixMode> {
  const { data: house } = await client.from('spaces').select('id').eq('slug', HOUSE_SPACE_SLUG).maybeSingle()
  const houseId = (house as { id: string } | null)?.id ?? null
  if (isHouseProgram({ ...plan, category: plan.category ?? null }, houseId)) return 'off'
  const [paid, setting] = await Promise.all([
    planIsPaywalled(client, plan.id, plan.space_tier_id),
    plan.remix_mode !== undefined ? Promise.resolve(plan.remix_mode) : readRemixSetting(client, plan.id),
  ])
  return remixModeFor({ house: false, paid, setting })
}

/** The owner's stored remix choice (journey_plans.remix_mode, JRN-035), read on its own rather than
 *  through PLAN_COLS so every plan read keeps working before the column is applied. A failed read is
 *  null, the default for the Journey's kind, which keeps a paid Journey closed. */
export async function readRemixSetting(client: SupabaseClient, planId: string): Promise<string | null> {
  const { data, error } = await client.from('journey_plans').select('remix_mode').eq('id', planId).maybeSingle()
  if (error) return null
  return (data as { remix_mode: string | null } | null)?.remix_mode ?? null
}

/** Is this one of Frequency's own Journeys (a Core Course or the house Space's)? Never remixed, so the
 *  remix switch does not show for it. */
export async function planIsHouseProgram(plan: Pick<JourneyPlan, 'space_id' | 'official' | 'category'>): Promise<boolean> {
  const { data: house } = await db().from('spaces').select('id').eq('slug', HOUSE_SPACE_SLUG).maybeSingle()
  return isHouseProgram({ ...plan, category: plan.category ?? null }, (house as { id: string } | null)?.id ?? null)
}

/** Save the owner's remix choice. Null puts it back to the default for its kind. Callers check the
 *  owner and refuse a house program; this validates the value. */
export async function setPlanRemixMode(planId: string, mode: RemixMode | null): Promise<{ ok: true } | { ok: false; error: string }> {
  if (mode !== null && !isRemixMode(mode)) return { ok: false, error: 'Pick how this Journey can be remixed.' }
  const { error } = await db().from('journey_plans').update({ remix_mode: mode, ...touch() } as never).eq('id', planId)
  if (error) {
    log.error('journeys.write_failed', { op: 'remix_mode', id: planId, error: error.message })
    return { ok: false, error: 'Could not save the remix setting. Try again.' }
  }
  return { ok: true }
}

/** The credit a remix carries: the Journey it came from and who made it. Null when this is not a
 *  remix. `source` is null when the original is gone or no longer public, so the line can still say
 *  it is a remix without linking somewhere the reader cannot open. */
export async function getRemixCredit(
  forkOf: string | null,
): Promise<{ source: { slug: string; title: string; author: PlanAuthor | null } | null } | null> {
  if (!forkOf) return null
  const { data } = await db().from('journey_plans').select('slug, title, author_id, visibility, status').eq('id', forkOf).maybeSingle()
  const row = data as { slug: string; title: string; author_id: string | null; visibility: PlanVisibility; status: PlanStatus | null } | null
  if (!row || row.visibility !== 'public' || row.status === 'rejected') return { source: null }
  return { source: { slug: row.slug, title: row.title, author: await getPlanAuthor(row.author_id) } }
}

/** How many PUBLIC remixes this Journey has (published to the library, not rejected). The raw
 *  forked_count also counts private drafts nobody shipped, so the page and the ranking read this. */
export async function countPublicRemixes(planId: string): Promise<number> {
  const { count } = await db()
    .from('journey_plans')
    .select('id', { count: 'exact', head: true })
    .eq('fork_of', planId)
    .eq('visibility', 'public')
    .neq('status', 'rejected')
  return count ?? 0
}

/** Fork (remix) a PUBLIC plan into a new private plan owned by the caller, copying its whole
 *  block tree (copyItemTree) and recording lineage (fork_of + source forked_count). Refused when
 *  getPlanRemixMode says 'off' (a Core Course, or a paid Journey its owner has not opened); an
 *  'outline' remix copies structure + titles only, never bodies or media (SCAN-727). Returns
 *  null when the source is not public or the copy did not fully land, so the caller never
 *  redirects to a broken fork. */
export async function forkPlan(profileId: string, planId: string): Promise<JourneyPlan | null> {
  const client = db()
  const { data: srcRow } = await client.from('journey_plans').select(PLAN_COLS).eq('id', planId).maybeSingle()
  const src = srcRow as JourneyPlan | null
  if (!src || src.visibility !== 'public') return null
  // One rule for the button and the copy (lib/journeys/remix-policy.ts): Core Courses never, paid
  // Space Journeys only when their owner opens them, free and community Journeys by default.
  const mode = await getPlanRemixMode(src, client)
  if (mode === 'off') return null
  const includeBodies = mode === 'full'

  const { data: forkRow } = await client
    .from('journey_plans')
    .insert({
      slug: slugify(src.title),
      title: src.title,
      summary: src.summary,
      author_id: profileId,
      visibility: 'private',
      fork_of: planId,
    })
    .select(PLAN_COLS)
    .maybeSingle()
  const fork = forkRow as JourneyPlan | null
  if (!fork) return null

  // Every row must land (block_type, parent_id and the rest ride along): a partial tree is a
  // broken Journey, so the fork is removed and null returned rather than redirected to.
  const copied = await copyItemTree(client, planId, fork.id, { includeBodies })
  if (!copied) {
    await client.from('journey_plans').delete().eq('id', fork.id)
    return null
  }
  const { data: cntRow } = await client.from('journey_plans').select('forked_count').eq('id', planId).maybeSingle()
  const forked = (cntRow as { forked_count: number } | null)?.forked_count ?? 0
  await client.from('journey_plans').update({ forked_count: forked + 1 }).eq('id', planId)

  return fork
}

/** Duplicate one of the caller's OWN journeys into a fresh PRIVATE draft, deep-copying the whole
 *  v2 block tree (phases -> modules -> lessons/practices) with parent ids remapped, plus the
 *  authoring settings (difficulty/category/tags/daily minutes/source outline/rewards/delivery).
 *  Unlike forkPlan (public-only, bodies withheld on a priced source), this copies any plan you
 *  own with its full content. Caller enforces ownership. Returns the new private-draft plan. */
export async function duplicatePlan(profileId: string, planId: string): Promise<JourneyPlan | null> {
  const client = db()
  const { data: srcRow } = await client
    .from('journey_plans')
    .select(`${PLAN_COLS}, source_overview`)
    .eq('id', planId)
    .maybeSingle()
  const src = srcRow as
    | (JourneyPlan & {
        difficulty: string | null
        category: string | null
        tags: string[] | null
        daily_minutes: number | null
        enroll_cap: number | null
        space_tier_id: string | null
        source_overview: string | null
      })
    | null
  if (!src) return null

  // The new plan: a private draft owned by the caller, never official/quest-linked. (Untyped
  // admin handle, so the newer columns need no cast — the whole module reads/writes untyped.)
  const { data: dupRow } = await client
    .from('journey_plans')
    .insert({
      slug: slugify(src.title),
      title: `${src.title} (copy)`.slice(0, 120),
      summary: src.summary,
      intro: src.intro,
      emoji: src.emoji,
      accent: src.accent,
      cover_image: src.cover_image,
      cover_focus: src.cover_focus,
      logo_image: src.logo_image,
      header_overlay_style: src.header_overlay_style,
      header_overlay_color: src.header_overlay_color,
      author_id: profileId,
      visibility: 'private',
      status: 'draft',
      completion_gems: src.completion_gems,
      drip_interval_days: src.drip_interval_days,
      ongoing: src.ongoing,
      sequential: src.sequential ?? false,
      certificate_enabled: src.certificate_enabled,
      difficulty: src.difficulty,
      category: src.category,
      tags: src.tags,
      daily_minutes: src.daily_minutes,
      enroll_cap: src.enroll_cap,
      // JRN-008: the copy stays in the source's Space (so it shows on that Space's Journeys tab and
      // its member-tier gate still names a tier of the Space that owns it).
      space_id: src.space_id,
      space_tier_id: src.space_tier_id,
      source_overview: src.source_overview,
      meeting: src.meeting,
    })
    .select(PLAN_COLS)
    .maybeSingle()
  const dup = dupRow as JourneyPlan | null
  if (!dup) return null

  // JRN-008: a partial tree is a broken Journey, so a failed copy removes the draft (as forkPlan
  // does) instead of redirecting the author into a half-empty one.
  const copied = await copyItemTree(client, planId, dup.id, { includeBodies: true })
  if (!copied) {
    await client.from('journey_plans').delete().eq('id', dup.id)
    return null
  }

  return dup
}

// --- Delete ---------------------------------------------------------------

/** Delete one journey plan (its items + adoptions cascade via FK). The single-plan admin
 *  removal behind deleteJourneyPlanAction; the action layer gates it (curators only). */
/** Retire EVERY member's active journey-sourced practice rows for a plan (all members at
 *  once — the pre-delete sweep). The FK on member_practices.journey_plan_id is SET NULL, so
 *  without this a deleted plan would orphan active journey rows nobody could ever reconcile
 *  (the retire-by-plan filters key on journey_plan_id). Never throws. */
async function retireAllJourneyRowsForPlan(planId: string): Promise<void> {
  try {
    await db()
      .from('member_practices')
      .update({ active: false, retired_at: new Date().toISOString(), retired_reason: 'dropped' })
      .eq('journey_plan_id', planId)
      .eq('source', 'journey')
      .eq('active', true)
  } catch {
    // best-effort; the delete still proceeds (rows orphan retired-less, but inactive-by-plan
    // cleanup is repairable by hand)
  }
}

export async function deletePlan(planId: string): Promise<JourneyWriteResult> {
  await retireAllJourneyRowsForPlan(planId)
  const { error } = await db().from('journey_plans').delete().eq('id', planId)
  if (error) log.error('journeys.delete_plan_failed', { planId, error: error.message })
  return error ? { ok: false, error: JOURNEY_WRITE_FAILED } : WRITE_OK
}

// --- Pillar map -----------------------------------------------------------

interface PlanPillarSlice {
  domainId: string | null
  count: number
}

/** Count a plan's items per Pillar (domain) — the plan's "coverage" read. */
export function planPillarMap(items: JourneyPlanItem[]): PlanPillarSlice[] {
  const counts = new Map<string | null, number>()
  for (const it of items) {
    const key = it.domain_id ?? it.practice?.domain_id ?? null
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return [...counts.entries()].map(([domainId, count]) => ({ domainId, count }))
}

// --- Cadence rhythm clock (shared by the nightly streak job + co-op math) -------

/** Parse a free-text cadence ("Daily", "3x a week", "Weekly", …) into a weekly
 *  target: how many of the last 7 days the practice should be logged. Unknown,
 *  weekly, or monthly cadences fall back to 1 (lenient — "did it recently" counts).
 *  Clamped to 1–7 since a 7-day window can't exceed 7 distinct days. */
export function weeklyTargetFromCadence(cadence: string | null): number {
  const c = (cadence ?? '').toLowerCase()
  const clamp = (n: number) => Math.min(7, Math.max(1, n))
  const num = c.match(/(\d+)\s*(x|×|times|day|\/|per)/)
  if (num) return clamp(parseInt(num[1], 10))
  if (/(daily|every ?day|each day)/.test(c)) return 7
  if (/(thrice|three times)/.test(c)) return 3
  if (/(twice|two times)/.test(c)) return 2
  return 1
}

// --- Lesson completion (ADR-244) ------------------------------------------
// Practices stay DERIVED from practice_logs; lesson/check blocks need real persistence,
// so their check-offs live in journey_lesson_progress (member-owned).

/** The set of lesson/check block ids a member has completed for a plan. */
export async function getCompletedLessonIds(profileId: string, planId: string): Promise<Set<string>> {
  const { data } = await db()
    .from('journey_lesson_progress')
    .select('item_id')
    .eq('profile_id', profileId)
    .eq('plan_id', planId)
  return new Set(((data as { item_id: string }[] | null) ?? []).map((r) => r.item_id))
}

/** Mark a lesson/check block complete for a member (idempotent on profile+item). */
export async function completeLesson(profileId: string, planId: string, itemId: string): Promise<JourneyWriteResult> {
  const { error } = await db()
    .from('journey_lesson_progress')
    .upsert({ profile_id: profileId, plan_id: planId, item_id: itemId }, { onConflict: 'profile_id,item_id' })
  return error ? writeFailed('completeLesson', itemId, error) : WRITE_OK
}

/** Undo a lesson completion (toggle off). */
export async function uncompleteLesson(profileId: string, itemId: string): Promise<JourneyWriteResult> {
  const { error } = await db().from('journey_lesson_progress').delete().eq('profile_id', profileId).eq('item_id', itemId)
  return error ? writeFailed('uncompleteLesson', itemId, error) : WRITE_OK
}

/** Everything the (discovery) Journey page needs for one plan by slug: the plan + items, plus
 *  whether the viewer has adopted it (an adopted learner is redirected to the v2 player). Null
 *  if the plan is gone. The v2 progress surface lives in lib/journeys/progress.ts (ADR-253). */
interface JourneyView {
  plan: JourneyPlan
  items: JourneyPlanItem[]
  adopted: boolean
}

export async function getJourneyView(
  profileId: string | null,
  slug: string,
): Promise<JourneyView | null> {
  const base = await getPlan(slug)
  if (!base) return null
  // `adopted` is what the Journey page reads as "inside": it sends an enrolled member on to the
  // Course. The Course's door also asks whether a membership still holds the Journey open, so the
  // page must ask the same thing or the two would send a lapsed member back and forth. With the
  // membership lapsed the page stays put and shows the way back in (the membership line and its
  // link); the access record and the progress are untouched.
  let adopted = profileId ? await isPlanAdopted(profileId, base.plan.id) : false
  if (adopted && profileId) {
    // Loaded here because it brings the whole membership and automation code with it, and this file
    // is read by public pages and the sitemap, which never ask this question.
    const { closedJourneyIds } = await import('@/lib/journeys/access-boundaries')
    if ((await closedJourneyIds(profileId, [base.plan.id])).has(base.plan.id)) adopted = false
  }
  return { plan: base.plan, items: base.items, adopted }
}
