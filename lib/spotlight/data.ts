import 'server-only'
import { listReadFailClosed } from '@/lib/discover'
import { createAdminClient } from '@/lib/supabase/admin'
import {
  readSpotlightPublished,
  readSpotlightLayoutRaw,
  readSpotlightBackgroundRaw,
  readSpotlightThemeRaw,
} from '@/lib/profile/spotlight-flags'
import {
  validateSpotlightLayout,
  validateSpotlightBackground,
} from '@/lib/spotlight/blocks/validate'
import type { SpotlightLayout, SpotlightBackground } from '@/lib/entity-blocks/spotlight'
import { validateSpotlightTheme, type SpotlightTheme } from '@/lib/spotlight/theme'
import { pickThemeSpaceAccent, themeOfLayout } from './space-accent'
import { readMemberGridLayout } from '@/lib/entity-blocks/member-grid-meta'
import type { EntityLayout } from '@/lib/entity-blocks/layout'
import { readPageSettings, type SpotlightPageSettings } from './link-in-bio'
import { getGuestbookForOwner, type GuestbookEntry } from './guestbook'
import { SPOTLIGHT_SELECT, type SpotlightRow } from './privacy'
import { upcomingEventFloor } from '@/lib/events/upcoming-floor'
import { getMemberPrograms } from './programs'
import { programsOptInFromGrid, type SpotlightPrograms } from './programs.shared'

// Server data for the PUBLIC Spotlight page. Anonymous visitors get no RLS, so this
// reads through the admin client and is fail-closed: it returns null unless the page
// is explicitly PUBLISHED. The published flag lives in `meta` (PII), so it is read in
// a SEPARATE gate query and never returned — the page row itself is the strict
// SPOTLIGHT_SELECT allowlist, with no meta/contact/geo columns.

interface SpotlightHostedEvent {
  id: string
  slug: string
  title: string
  starts_at: string
}

export interface SpotlightData {
  profile: SpotlightRow
  hostedEvents: SpotlightHostedEvent[]
  /** True when the member can receive tips right now (payouts live and their account ready). A boolean
   *  only, never a Stripe id. Computed for the PUBLIC page; the in-app profile has its own Tip button. */
  canTip: boolean
  /** The public Circles, Journeys and Spaces the member opted to show (SPL-04). Empty unless a switch is on. */
  programs: SpotlightPrograms
  /** The member's validated block layout (empty when they haven't customized). */
  layout: SpotlightLayout
  /** The validated optional background image. */
  background: SpotlightBackground
  /** The validated custom theme (colours/gradient/fonts/card). */
  theme: SpotlightTheme
  /** Lifetime Zaps earned (one SQL aggregate) — a gamification stat the member can display. */
  totalZaps: number
  /** Count-only aggregates for the "What I give back" block (no rows, no identities). */
  contributionCounts: { eventsHosted: number; journeysFinished: number }
  /** The newest visible Guestbook notes (spotlight_guestbook), signer identity resolved
   *  server-side from each signer's public profile. Hidden entries never appear. */
  guestbook: GuestbookEntry[]
  /** The member's saved unified GRID layout (ADR-508 U2b), read fail-safe off meta.entityGrid. Null when
   *  absent / malformed so the module render falls back to the fresh member default. DELIBERATELY
   *  separate from the live Puck nodes (meta.spotlight.*): reading it never affects the Puck render. */
  grid: EntityLayout | null
  /** The link-in-bio settings (links, social row, Show Frequency features). `configured` is false until the
   *  member saves the editor, and then the public page keeps its older render. */
  page?: SpotlightPageSettings
}

/** Can this member receive a tip right now? The same rule as the in-app profile's `canTipRecipient`
 *  (payouts live + recipient payouts-ready + a paying account). Reads only the two readiness booleans through
 *  getConnectStatus and returns a boolean. FAIL-CLOSED: any error reads as "no". */
export async function readCanTip(profileId: string): Promise<boolean> {
  try {
    const { payoutsLive, getConnectStatus } = await import('@/lib/billing/connect')
    if (!(await payoutsLive())) return false
    if ((await getConnectStatus(profileId)).ready !== true) return false
    // Only a paying account takes tips (ADR-1978): asked last, so it runs only for a ready recipient.
    const { profileCanTakeTips } = await import('@/lib/pricing/paying-accounts')
    return await profileCanTakeTips(profileId)
  } catch (e) {
    console.error('[spotlight] canTip read failed; hiding the Tip jar', e instanceof Error ? e.message : e)
    return false
  }
}

/**
 * Load a member's published Spotlight by handle, or null when it doesn't exist, is
 * inactive/system, or is not published. The publish gate reads `meta` in isolation;
 * the returned profile carries only allowlisted columns.
 *
 * This is the PUBLIC mini-site reader (fail-closed on publish). The in-app profile uses
 * `getMemberProfileModules` (below), which shares this exact safe/allowlisted read but
 * drops the publish gate.
 */
export async function getPublishedSpotlight(handle: string): Promise<SpotlightData | null> {
  return loadMemberSpotlight(handle, { requirePublished: true })
}

/** Published Spotlight handles for sitemap + generateStaticParams (SCAN-642).
 *  Same publish gate as getPublishedSpotlight: is_active, not system, meta.spotlight.published.
 *  Only the indexable ones: a bio under 12 words is a thin page (SCAN-1277). */
export async function listPublishedSpotlightHandles(limit = 1000, opts: { failClosed?: boolean } = {}): Promise<string[]> {
  const admin = createAdminClient()
  const query = () => admin
    .from('profiles')
    .select('handle, bio')
    .eq('is_active', true)
    .eq('is_system', false)
    .filter('meta->spotlight->>published', 'eq', 'true')
    .limit(limit)
  const data = opts.failClosed
    ? await listReadFailClosed<{ handle: string | null; bio?: string | null }>('sitemap.profiles', query)
    : (await query()).data
  if (!Array.isArray(data)) return []
  // A Spotlight whose bio is under 12 words stays out of the sitemap and the prebuilt set (SCAN-1277).
  // The page still renders on request and says noindex on the same rule (lib/seo/thin-spotlight.ts).
  // Written inline, not imported, because scripts/probes/sitemap-legacy-readers.mjs runs this body on
  // its own; lib/seo/thin-spotlight.test.ts pins the two to the same number of words.
  return (data as { handle: string | null; bio?: string | null }[])
    .filter((p) => (p.bio ?? '').trim().split(/\s+/).filter(Boolean).length >= 12)
    .map((p) => p.handle)
    .filter((h): h is string => typeof h === 'string' && h.length > 0)
}

/**
 * Load a member's profile-block data for the IN-APP profile (`/people/<handle>`), decoupled from the
 * Spotlight publish gate (ADR-522). Every signed-in member's own grid renders here regardless of tier or
 * `meta.spotlight.published`, so the in-app profile looks uniform member-to-member. The read stays exactly
 * as SAFE as the public reader — admin client, the SPOTLIGHT_SELECT column allowlist, layout validated on
 * read — just NOT publish/tier-gated. Returns null only when the profile is missing / inactive / system.
 *
 * DELIBERATELY does not gate on publish: the public `/spotlight` mini-site keeps its own gate
 * (getPublishedSpotlight). The member's saved grid (meta.entityGrid → `.grid`) drives the render; the
 * caller falls back to the default starter layout via resolveRows when it is null.
 */
export async function getMemberProfileModules(handle: string): Promise<SpotlightData | null> {
  return loadMemberSpotlight(handle, { requirePublished: false })
}

/**
 * The shared reader behind both entry points. `requirePublished` is the ONLY difference: the public
 * mini-site fails closed on it; the in-app profile does not. Everything else (the column allowlist, the
 * validate-on-read security boundary, the derived grid) is identical, so the two surfaces never drift.
 */
async function loadMemberSpotlight(
  handle: string,
  { requirePublished }: { requirePublished: boolean },
): Promise<SpotlightData | null> {
  const admin = createAdminClient()

  // Gate: resolve the profile + its publish flag + editor layout from meta (meta itself
  // is never returned — only the validated layout/background derived from it).
  const { data: gate } = await admin
    .from('profiles')
    .select('id, auth_user_id, is_active, is_system, meta, lifetime_zaps')
    .eq('handle', handle)
    .maybeSingle()

  const g = gate as { id?: string; auth_user_id?: string | null; is_active?: boolean; is_system?: boolean; meta?: unknown; lifetime_zaps?: number | null } | null
  if (!g?.id || g.is_active === false || g.is_system === true) return null
  if (requirePublished && !readSpotlightPublished(g.meta)) return null

  // Validate the stored layout/background ON READ (the security boundary): a tampered
  // meta blob is coerced to a safe subset, asset paths pinned to this owner's folder.
  const ownerAuthId = g.auth_user_id ?? ''
  const layout = validateSpotlightLayout(readSpotlightLayoutRaw(g.meta), ownerAuthId)
  const background = validateSpotlightBackground(readSpotlightBackgroundRaw(g.meta), ownerAuthId)
  const stored = validateSpotlightTheme(readSpotlightThemeRaw(g.meta))
  // ONE ACCENT: a themed Spotlight wears the accent of its owner's Space in the same theme (lib/spotlight/space-accent.ts).
  const layoutTheme = themeOfLayout(stored.layout)
  const spaceAccent = layoutTheme ? await readThemeSpaceAccent(admin, g.id, layoutTheme) : null
  const theme = spaceAccent ? { ...stored, accent: spaceAccent } : stored

  // Page row: the explicit allowlist only.
  const { data: row } = await admin
    .from('profiles')
    .select(SPOTLIGHT_SELECT)
    .eq('id', g.id)
    .maybeSingle()
  if (!row) return null

  // Upcoming events this member hosts (public, not cancelled). Best-effort.
  const { data: events } = await admin
    .from('events')
    .select('id, slug, title, starts_at')
    .eq('host_id', g.id)
    .eq('status', 'published')
    .eq('is_cancelled', false)
    .is('removed_at', null) // LIVE-3435: a removed event never lists (its page 404s)
    .gte('starts_at', upcomingEventFloor())
    .order('starts_at', { ascending: true })
    .limit(5)

  // Lifetime Zaps from the authoritative profiles.lifetime_zaps column — the same
  // headline number the dashboard and the profile standing show. (The old
  // crew_completions-only subtotal read 0 for members whose Zaps come from posts,
  // reactions, joins, etc., so the stat never appeared.)
  const totalZaps = Number(g.lifetime_zaps ?? 0)

  // The member's saved unified grid layout (U3 module render), read fail-safe off the SAME meta blob the
  // publish/layout gate already loaded — no extra query. Never returned raw; only the parsed layout.
  const grid = readMemberGridLayout(g.meta)

  // The visible Guestbook notes, resolved in parallel with the other per-owner reads. The Programs block (SPL-04) reads only what the member switched
  // on in that block, so it costs nothing for everyone else; it fails closed to empty lists.
  const [guestbook, canTip, programs, contributionCounts] = await Promise.all([
    getGuestbookForOwner(g.id),
    // Public page only: the in-app profile already carries the real Tip button.
    requirePublished ? readCanTip(g.id) : Promise.resolve(false),
    getMemberPrograms(g.id, programsOptInFromGrid(grid)),
    getContributionCounts(g.id),
  ])

  return {
    profile: row as unknown as SpotlightRow,
    hostedEvents: (events ?? []) as SpotlightHostedEvent[],
    canTip,
    programs,
    layout,
    background,
    theme,
    totalZaps,
    contributionCounts,
    guestbook,
    grid,
    page: readPageSettings(g.meta),
  }
}

/** ONE ACCENT: the brand accent of the owner's Space that wears `theme` (lib/spotlight/space-accent.ts), or null. One small
 *  read, only for a themed Spotlight. Fails closed to null. */
async function readThemeSpaceAccent(admin: ReturnType<typeof createAdminClient>, profileId: string, theme: string): Promise<string | null> {
  try {
    const { data } = await admin
      .from('spaces')
      .select('brand_accent, preferences')
      .eq('owner_profile_id', profileId)
      .order('created_at', { ascending: true })
      .limit(20)
    return pickThemeSpaceAccent((data ?? []) as { brand_accent: string | null; preferences: unknown }[], theme)
  } catch {
    return null
  }
}

/** The "What I give back" aggregates: two HEAD counts (no rows come back, nothing identifies anyone). Events
 *  hosted counts the member's public, published, not-cancelled events of all time (the same filter the
 *  upcoming list uses); Journeys finished counts their stamped-complete enrollments. FAIL CLOSED to 0. */
async function getContributionCounts(profileId: string): Promise<{ eventsHosted: number; journeysFinished: number }> {
  try {
    const admin = createAdminClient()
    const [events, journeys] = await Promise.all([
      admin
        .from('events')
        .select('id', { count: 'exact', head: true })
        .eq('host_id', profileId)
        .eq('status', 'published')
        .eq('is_cancelled', false),
      admin
        .from('journey_enrollments')
        .select('id', { count: 'exact', head: true })
        .eq('profile_id', profileId)
        .not('completed_at', 'is', null),
    ])
    return { eventsHosted: events.count ?? 0, journeysFinished: journeys.count ?? 0 }
  } catch {
    return { eventsHosted: 0, journeysFinished: 0 }
  }
}
