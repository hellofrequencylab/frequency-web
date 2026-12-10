'use server'

// CLIENT-CALLABLE READ GETTERS for the inline-first admin rail (ADR-514). The standardized admin bar
// renders the Space's config surfaces (Basics / Page / Mode) INLINE, but those editors were built as
// SERVER-fed pages. These getters let the client bar's thin wrapper modules self-fetch exactly the prop
// bundle each editor's page assembles, mirroring the circle-settings-module pattern
// (components/admin/modules/circle-settings-module.tsx → getCircleAdminData):
//   • each RE-GATES server-side (resolveSpaceManageAccess, plus the same per-Space function check the
//     page uses) and returns NULL when the viewer cannot manage — so the wrapper renders nothing
//     (fail-safe: a flattened bar never weakens a gate);
//   • each returns only SERIALIZABLE data (plain values crossing the RSC boundary; no React, no Icons);
//   • these are READ-ONLY — no write action changes. SpaceSettingsForm / SpacePagePanel / ModeSettings
//     already re-gate their own writes server-side, so this is convenience over an unchanged authority.
//
// Co-located under the Space manage tree beside the layout + mode actions these mirror.

import { envFlag } from '@/lib/env/string'
import { createAdminClient } from '@/lib/supabase/admin'
import { readSiteStyle, type SiteStyle } from '@/lib/theme/site-style'
import { pickedSpaceLook, themeSpaceLook, type SpaceLookId } from '@/lib/theme/space-looks'
import { getCallerProfile } from '@/lib/auth'
import { renderPathEnabled } from '@/lib/platform-flags'
import { ownerNodeLayout } from '@/lib/entity-blocks/node-seed'
import type { NodeLayout } from '@/lib/entity-blocks/node-tree'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import {
  resolveSpaceManageAccess,
  getSpaceCapabilities,
  spaceCanUseFullWebsite,
} from '@/lib/spaces/entitlements'
import { spaceFunctionAccess, type SpaceFunctionKey } from '@/lib/spaces/functions'
import { isConsoleSpaceType } from '@/lib/spaces/types'
import { SPACE_PLAN_LABEL } from '@/lib/pricing/plans'
import { listSpaceMembers } from '@/lib/spaces/membership'
import { listSpaceAvailability } from '@/lib/spaces/booking'
import { listAllMembershipTiers } from '@/lib/spaces/memberships'
import { listAllTicketTiers } from '@/lib/spaces/tickets'
import { getDeals } from '@/lib/crm/pipeline'
import { listSpaceCampaigns } from '@/lib/spaces/campaigns'
import { listEventsForSpace } from '@/lib/events/store'
import { countSeries, type SeriesRow } from '@/lib/events/series'
import { upcomingEventFloor } from '@/lib/events/upcoming-floor'
import { listSpaceCodes } from '@/lib/qr/space-codes'
import {
  readProfilePages,
  hasPage,
  HOME_SLUG,
  MAX_PROFILE_PAGES,
} from '@/lib/spaces/profile-pages'
import { readCoverScrim, readCoverFocus, readLogoBackdrop } from './layout/preferences'
import { readHeaderCtaPreference, type HeaderCtaPreference } from '@/lib/spaces/header-cta'
import { defaultPrimaryCtaLabel } from '@/lib/spaces/profile-config'
import { enabledFunctionKeys } from '@/lib/spaces/profile-modules'
import { partitionSpaceBlocks } from '@/lib/entity-blocks/space-blocks'
import {
  existingFunctionBackedBlocks,
  spaceBlockPickerData,
  FUNCTION_BACKED_BLOCK_TYPES,
  type BlockPickerData,
} from '@/lib/entity-blocks/block-data-sources'
import { PICKER_DATA_BLOCK_IDS } from '@/lib/entity-blocks/block-content'
import { parseEntityLayout, resolveRows, type RowDef } from '@/lib/entity-blocks/layout'
import type { BlockStyle } from '@/lib/entity-blocks/block-content'
import { readHeroConfig, heroCtaFromPreference } from '@/lib/spaces/hero-config'
import type { HeroEditorValues } from '@/lib/spaces/hero-config'
import { readProfileData, isServiceListed, type SpaceProfileData } from '@/lib/spaces/profile-data'
import { readWebsitePublished } from '@/lib/spaces/website'
import { parseSpaceTheme, type SpaceThemeId } from '@/lib/theme/space-themes'

/** The identity values the Info & Connect slice carries beside its business blob. This was the DTO of
 *  the retired /settings/basics form (ADR-1336); the rail module reads `about` from it, and the rest
 *  rides along so the bundle shape is unchanged. */
interface SpaceSettingsValues {
  brandName: string
  brandAccent: string
  brandLogoUrl: string
  coverImageUrl: string
  about: string
  tagline: string
  visibility: 'network' | 'private'
  theme: SpaceThemeId
}

/** The upper bound on the upcoming-events read behind the Calendar box's stat. The Calendar console itself
 *  reads at most 200 events, so the rail's count uses the SAME ceiling rather than a second, unbounded
 *  query (ADR-846). */
const EVENT_COUNT_LIMIT = 200

// ── Basics (space.basics) ──────────────────────────────────────────────────────────────────────────
// The Info & Connect prop bundle, read by the rail module AND the Manage hub's identity editor
// (manage/identity-editor.tsx, the one settings door since ADR-1336). Read-gated on manage access; the
// form's own updateSpaceProfile re-checks canEditProfile, so readOnly is UX.

interface SpaceBasicsData {
  spaceId: string
  slug: string
  initial: SpaceSettingsValues
  /** The central business blob (Story + contact + socials) the Business info form edits alongside the
   *  profile columns (the profile+identity rework — Section 1 is every WORD in one place). */
  business: SpaceProfileData
  readOnly: boolean
}

type ExtraRow = { about?: string | null; tagline?: string | null; visibility?: string | null }

/** Read the not-yet-typed profile columns (about / tagline / visibility) for a Space id (ADR-246). */
async function readProfileExtras(spaceId: string): Promise<ExtraRow> {
  try {
    const { data } = (await createAdminClient()
      .from('spaces')
      .select('about, tagline, visibility')
      .eq('id', spaceId)
      .maybeSingle()) as { data: ExtraRow | null }
    return data ?? {}
  } catch {
    return {}
  }
}

// ── Shared resolve + pure builders (ADR-550) ─────────────────────────────────────────────────────────
// Each rail getter below resolves the SAME heavy chain (caller → visible space → manage access → caps →
// extras) and then assembles its per-module bundle. The standardized rail mounts ~5 of these modules,
// each a SEPARATE server action, so React's per-request cache never dedupes the chain across them — the
// slow rail. The bundled getters (getSpaceRailCore + getSpaceRailExtras below) run the resolve ONCE and
// call the SAME pure `buildXData` helpers, so the bundles and the individual getters can never drift.
// Each getter stays for isolation (a module mounted outside the rail, or a bundle miss, self-fetches
// exactly as before).

type ResolvedSpaceRow = NonNullable<Awaited<ReturnType<typeof getVisibleSpaceBySlug>>>
type SpaceCaps = Awaited<ReturnType<typeof getSpaceCapabilities>>

/** Assemble the Basics bundle from the already-resolved space/caps/extras. Pure + synchronous, shared by
 *  getSpaceBasicsData and getSpaceRailCore so the two never drift. */
function buildBasicsData(
  space: ResolvedSpaceRow,
  caps: SpaceCaps,
  staffViewing: boolean,
  extras: ExtraRow,
): SpaceBasicsData {
  const canUseProfile = staffViewing || spaceFunctionAccess(space, 'profile', caps.role)
  const initial: SpaceSettingsValues = {
    brandName: space.brandName ?? '',
    brandAccent: space.brandAccent ?? '',
    brandLogoUrl: space.brandLogoUrl ?? '',
    coverImageUrl: space.coverImageUrl ?? '',
    about: extras.about ?? '',
    tagline: extras.tagline ?? '',
    visibility: extras.visibility === 'private' ? 'private' : 'network',
    theme: parseSpaceTheme(space.preferences),
  }
  return {
    spaceId: space.id,
    slug: space.slug,
    initial,
    business: readProfileData(space.preferences),
    readOnly: staffViewing || !canUseProfile,
  }
}

/** The Basics editor's data, or null when the viewer cannot manage this Space (fail-safe → the wrapper
 *  renders nothing). Re-gates exactly like the hub page: resolveSpaceManageAccess + the `profile`
 *  per-Space function (read-only when the viewer lacks it or is a staff previewer). */
export async function getSpaceBasicsData(slug: string): Promise<SpaceBasicsData | null> {
  const caller = await getCallerProfile()
  const viewerProfileId = caller?.id ?? null

  const space = await getVisibleSpaceBySlug(slug, viewerProfileId)
  if (!space) return null

  const { canManage, staffViewing } = await resolveSpaceManageAccess(
    space,
    viewerProfileId,
    caller?.webRole,
  )
  if (!canManage && !staffViewing) return null

  const [caps, extras] = await Promise.all([
    getSpaceCapabilities(space, viewerProfileId),
    readProfileExtras(space.id),
  ])
  return buildBasicsData(space, caps, staffViewing, extras)
}

// ── Identity & Branding (space.branding) ─────────────────────────────────────────────────────────────
// The Identity & Branding form bundle (Section 1 of the standardized rail, ADR-535): everything that shows
// in the header HERO — brand name, tagline, header + logo images, the Hero cover style, and the brand
// accent. Read-gated exactly like Info & Connect (manage access + the `profile` function); each control
// re-gates its own write server-side.

interface SpaceBrandingData {
  spaceId: string
  slug: string
  brandName: string
  tagline: string
  coverImageUrl: string | null
  brandLogoUrl: string | null
  coverScrim: ReturnType<typeof readCoverScrim>
  /** Whether the brand logo chip keeps its white plate ('plate', the default) or sits bare on the
   *  cover ('none'), so the rail's Logo backdrop buttons render with the current pick selected. */
  logoBackdrop: ReturnType<typeof readLogoBackdrop>
  /** The saved hero cover FOCAL POINT (CSS object-position "x% y%"), for the header-focus picker.
   *  Defaults to centered ("50% 50%") when unset. */
  coverFocus: string
  accent: string
  /** The owner's saved header-CTA override (preferences.headerCta), or null when unset (the header uses
   *  the per-type default). Serializable, so it crosses the RSC boundary to the branding form. */
  headerCta: HeaderCtaPreference | null
  /** The per-type default CTA label, shown as the placeholder when no override is set. */
  defaultCtaLabel: string
  /** The Space PAGE STYLE (ADR-578): the typography + shape identity id (preferences.theme), so the rail's
   *  Identity & Branding section can render the six-option style chooser with the current pick selected. */
  pageTheme: SpaceThemeId
  /** The site style (ADR-1726): theme, website fonts, sync and the Space page's own fonts. */
  siteStyle: SiteStyle
  /** The Space page look the owner picked (ADR-2019), or null when the page follows its theme's. */
  spaceLook: SpaceLookId | null
  /** The look the Space's theme maps to (lib/theme/space-looks.ts). */
  themeLook: SpaceLookId
  readOnly: boolean
}

/** Assemble the Identity & Branding bundle from the already-resolved space/caps/extras. Pure, shared by
 *  getSpaceBrandingData and getSpaceRailCore. */
function buildBrandingData(
  space: ResolvedSpaceRow,
  caps: SpaceCaps,
  staffViewing: boolean,
  extras: ExtraRow,
): SpaceBrandingData {
  const canUseProfile = staffViewing || spaceFunctionAccess(space, 'profile', caps.role)
  return {
    spaceId: space.id,
    slug: space.slug,
    brandName: space.brandName ?? '',
    tagline: extras.tagline ?? '',
    coverImageUrl: space.coverImageUrl ?? null,
    brandLogoUrl: space.brandLogoUrl ?? null,
    coverScrim: readCoverScrim(space.preferences),
    logoBackdrop: readLogoBackdrop(space.preferences),
    coverFocus: readCoverFocus(space.preferences),
    accent: space.brandAccent ?? '',
    headerCta: readHeaderCtaPreference(space.preferences),
    defaultCtaLabel: defaultPrimaryCtaLabel(space.type),
    pageTheme: parseSpaceTheme(space.preferences),
    siteStyle: readSiteStyle(space.preferences),
    spaceLook: pickedSpaceLook(space.preferences),
    themeLook: themeSpaceLook(space.preferences),
    readOnly: staffViewing || !canUseProfile,
  }
}

/** The Identity & Branding editor's data, or null when the viewer cannot manage this Space (fail-safe →
 *  the wrapper renders nothing). Mirrors getSpaceBasicsData's gate. */
export async function getSpaceBrandingData(slug: string): Promise<SpaceBrandingData | null> {
  const caller = await getCallerProfile()
  const viewerProfileId = caller?.id ?? null

  const space = await getVisibleSpaceBySlug(slug, viewerProfileId)
  if (!space) return null

  const { canManage, staffViewing } = await resolveSpaceManageAccess(
    space,
    viewerProfileId,
    caller?.webRole,
  )
  if (!canManage && !staffViewing) return null

  const [caps, extras] = await Promise.all([
    getSpaceCapabilities(space, viewerProfileId),
    readProfileExtras(space.id),
  ])
  return buildBrandingData(space, caps, staffViewing, extras)
}

// ── Settings (space.settings) ────────────────────────────────────────────────────────────────────────
// The lower Settings section (ADR-535): the less-frequent knobs pulled OUT of the forward-facing sections —
// the star rating + count, and who can find this space (visibility). Read-gated like Info & Connect; each
// write re-gates server-side.

interface SpaceSettingsData {
  spaceId: string
  slug: string
  rating: string
  ratingCount: string
  visibility: 'network' | 'private'
  readOnly: boolean
}

/** Assemble the Settings bundle from the already-resolved space/caps/extras. Pure, shared by
 *  getSpaceSettingsData and getSpaceRailCore. */
function buildSettingsData(
  space: ResolvedSpaceRow,
  caps: SpaceCaps,
  staffViewing: boolean,
  extras: ExtraRow,
): SpaceSettingsData {
  const canUseProfile = staffViewing || spaceFunctionAccess(space, 'profile', caps.role)
  const business = readProfileData(space.preferences)
  return {
    spaceId: space.id,
    slug: space.slug,
    rating: business.rating ?? '',
    ratingCount: business.ratingCount ?? '',
    visibility: extras.visibility === 'private' ? 'private' : 'network',
    readOnly: staffViewing || !canUseProfile,
  }
}

/** The Settings section's data, or null when the viewer cannot manage this Space (fail-safe). */
export async function getSpaceSettingsData(slug: string): Promise<SpaceSettingsData | null> {
  const caller = await getCallerProfile()
  const viewerProfileId = caller?.id ?? null

  const space = await getVisibleSpaceBySlug(slug, viewerProfileId)
  if (!space) return null

  const { canManage, staffViewing } = await resolveSpaceManageAccess(
    space,
    viewerProfileId,
    caller?.webRole,
  )
  if (!canManage && !staffViewing) return null

  const [caps, extras] = await Promise.all([
    getSpaceCapabilities(space, viewerProfileId),
    readProfileExtras(space.id),
  ])
  return buildSettingsData(space, caps, staffViewing, extras)
}

// ── Page (space.layout) ──────────────────────────────────────────────────────────────────────────────
// The SpacePagePanel prop bundle the /manage/layout page assembles (manage/layout/page.tsx). Read-gated
// on manage access; every write re-gates canEditProfile in its own action, so readOnly is UX.

interface SpacePageData {
  slug: string
  pages: ReturnType<typeof readProfilePages>
  activePageSlug: string
  maxPages: number
  coverScrim: ReturnType<typeof readCoverScrim>
  accent: string
  businessInfo: SpaceProfileData
  coverImageUrl: string | null
  brandLogoUrl: string | null
  websitePublished: boolean
  /** The profile page's DRAFT/PUBLISHED status (preferences.profilePublished). Defaults TRUE when absent
   *  so every Space that predates the flag reads as published (non-breaking). Drives the rail publish bar. */
  profilePublished: boolean
  canManagePages: boolean
  readOnly: boolean
}

/** The Page editor's data, or null when the viewer cannot manage this Space / the type has no console
 *  (fail-safe). `pageSlug` picks which page's blocks the panel edits (default Home), mirroring the
 *  page's `?page=` param. Re-gates exactly like manage/layout/page.tsx. */
/** Assemble the Page bundle from the already-resolved space + access flags, or null when the type has no
 *  console (fail-safe). Pure, shared by getSpacePageData and getSpaceRailCore. `pageSlug` picks which
 *  page's blocks the panel edits (default Home). */
function buildPageData(
  space: ResolvedSpaceRow,
  staffViewing: boolean,
  canManage: boolean,
  pageSlug?: string,
): SpacePageData | null {
  if (!isConsoleSpaceType(space.type)) return null

  const coverScrim = readCoverScrim(space.preferences)
  const pages = readProfilePages(space.preferences)
  const requested = (pageSlug ?? HOME_SLUG).trim().toLowerCase()
  const activePageSlug = hasPage(space.preferences, requested) ? requested : HOME_SLUG

  return {
    slug: space.slug,
    pages,
    activePageSlug,
    maxPages: MAX_PROFILE_PAGES,
    coverScrim,
    accent: space.brandAccent ?? '',
    businessInfo: readProfileData(space.preferences),
    coverImageUrl: space.coverImageUrl ?? null,
    brandLogoUrl: space.brandLogoUrl ?? null,
    websitePublished: readWebsitePublished(space.preferences),
    // Default TRUE when the flag is absent, so a pre-flag Space is never shown as an unpublished draft.
    profilePublished:
      !space.preferences ||
      typeof space.preferences !== 'object' ||
      (space.preferences as Record<string, unknown>).profilePublished !== false,
    canManagePages: spaceCanUseFullWebsite(space),
    readOnly: staffViewing && !canManage,
  }
}

export async function getSpacePageData(
  slug: string,
  pageSlug?: string,
): Promise<SpacePageData | null> {
  const caller = await getCallerProfile()
  const viewerProfileId = caller?.id ?? null

  const space = await getVisibleSpaceBySlug(slug, viewerProfileId)
  if (!space) return null

  const { canManage, staffViewing } = await resolveSpaceManageAccess(
    space,
    viewerProfileId,
    caller?.webRole,
  )
  if (!canManage && !staffViewing) return null

  return buildPageData(space, staffViewing, canManage, pageSlug)
}

// ── The in-rail Space page builder seed (ADR-516 Phase D) ────────────────────────────────────────────
// The Space builder + the owner's live page preview seed the shared entity-layout store from the SAME
// persisted layout (spaces.preferences.profileLayout), resolved to the freeform rows for the space kind.
// RE-GATES on manage access (canManage; a staff previewer cannot edit the page, so gets no builder) and
// returns NULL otherwise (fail-safe → the builder renders nothing). READ-ONLY + serializable (RowDef is
// plain data), so the client builder self-fetches it exactly like the personal Layout getter.

interface SpaceLayoutRailData {
  /** The Space slug — the builder guards that this matches the page it is mounted on (self-owner). */
  slug: string
  /** The persisted freeform rows (resolveRows over the saved profileLayout → the basic starter when empty). */
  rows: RowDef[]
  /** The persisted hidden block ids (blocks kept in place but off the render). */
  hidden: string[]
  /** Per-block authored content (ADR-528), keyed by block id. The builder's FIRST seed of the shared store
   *  wins (profile-layout-context), so this MUST travel with the rows: seeding rows without content blanked
   *  every authored block on the edit canvas whenever the rail mounted before the live grid (owner report,
   *  2026-07-28 — headings, features and cards all rendered their empty-state scaffolding in edit mode while
   *  the published page kept the content). */
  content: Record<string, Record<string, unknown>>
  /** Per-block style (ADR-528) — travels with content for the same first-seed reason. */
  style: Record<string, BlockStyle>
  /** Whether the space has ever saved a layout (else the resolved rows are the default seed → show starters). */
  customized: boolean
  /** Space blocks locked behind a function this space does not have on, OR (ADR-573 item 6) a function-backed
   *  block that has no data yet — held out of the picker + bench until the function exists AND has items. */
  lockedIds: string[]
  /** The edit-panel PICKER payload per function-backed block (ADR-573 item 5): the Space's live items + the
   *  create link. Keyed by block id; a block absent here has no picker. Serializable (plain data). */
  pickerData: Record<string, BlockPickerData>
  /** The stored document read as NODES, present ONLY while render_path_space_profile is on (E0 task 12b): the
   *  rail then mounts the node page builder instead of the type-keyed one. Absent (undefined) otherwise. */
  nodeLayout?: NodeLayout
  /** The Space id the live-collaboration channel is named for. Present only while EDITOR_COLLAB is on. */
  collabEntityId?: string
  /** True only while SPACE_PAGE_DEVICE_OVERRIDES is on with the node document: the builder shows its device switcher. */
  deviceSettings?: boolean
  /** The pinned Top Hero's current values (operator overrides, else the Space's brand name / tagline), so the
   *  fixed hero editor opens showing what is on the page. Serializable (plain strings). */
  hero: HeroEditorValues
}

/** Assemble the builder seed from the already-resolved space, or null when the viewer cannot manage this
 *  Space (fail-safe → the builder renders nothing). Shared by getSpaceLayoutRailData and getSpaceRailExtras.
 *  A staff previewer cannot edit the page, so `canManage` gates it (not staffViewing). ASYNC (ADR-573): it
 *  now reads the Space's function-backed data twice, both bound to space.id and both fail-safe:
 *   • item 6 — existingFunctionBackedBlocks(space.id) → the finer palette gate (a function-backed block is
 *     locked until it EXISTS + has items), composed with the switch gate in partitionSpaceBlocks.
 *   • item 5 — spaceBlockPickerData(space.id, slug, PICKER_DATA_BLOCK_IDS) → the picker choices + create link
 *     for each data-source-backed block. */
/** The pinned Top Hero's current values (operator overrides atop the Space's brand name / tagline), so the
 *  fixed hero editor and the Identity & Branding form open showing what the cover paints. PURE + synchronous
 *  (no query), so the fast core bundle can carry it without waiting on the layout slice's picker reads. */
function buildHero(space: ResolvedSpaceRow): HeroEditorValues {
  const prefs = space.preferences
  const heroConfig = readHeroConfig(prefs)
  const cta = heroCtaFromPreference(readHeaderCtaPreference(prefs))
  return {
    height: heroConfig.height,
    buttonOrientation: heroConfig.buttonOrientation,
    eyebrow: heroConfig.eyebrow,
    heading: heroConfig.heading ?? space.brandName ?? space.name,
    tagline: heroConfig.tagline ?? space.tagline ?? undefined,
    ctaLabel: cta.label || undefined,
    ctaUrl: cta.url || undefined,
  }
}

async function buildLayoutData(space: ResolvedSpaceRow, canManage: boolean): Promise<SpaceLayoutRailData | null> {
  if (!canManage) return null

  // DRAFT / PUBLISH SPLIT: the EDITOR seeds from the DRAFT node when one exists, else the PUBLISHED node
  // (`profileLayoutDraft ?? profileLayout`) — so an in-progress draft is resumed, while a Space that has
  // never drafted falls back to what is live. Autosave writes only the draft; publish promotes it. The
  // PUBLIC visitor render (spaces/[slug]/(profile)/page.tsx) keeps reading `profileLayout` unchanged.
  const prefs = space.preferences
  const prefsObj =
    prefs && typeof prefs === 'object' && !Array.isArray(prefs) ? (prefs as Record<string, unknown>) : null
  const rawLayout = prefsObj ? (prefsObj.profileLayoutDraft ?? prefsObj.profileLayout) : null
  const saved = parseEntityLayout(rawLayout)

  // item 6 (existing-function gate) + item 5 (picker data) resolve independently — one parallel pass on the
  // rail's open path. Both are fail-safe (a reader that throws yields an empty set / empty item list), so a
  // transient miss degrades to "the block stays locked" / "the picker shows the create link", never a crash.
  const [existing, pickerData, nodePath] = await Promise.all([
    existingFunctionBackedBlocks(space.id),
    spaceBlockPickerData(space.id, space.slug, PICKER_DATA_BLOCK_IDS),
    renderPathEnabled('space_profile'),
  ])
  const { lockedIds } = partitionSpaceBlocks(enabledFunctionKeys(space), {
    functionBacked: new Set(FUNCTION_BACKED_BLOCK_TYPES),
    existing,
  })

  return {
    slug: space.slug,
    rows: resolveRows(saved, 'space'),
    hidden: saved?.hidden ?? [],
    // Authored content + style ride the same seed as the rows (already parsed + sanitized by
    // parseEntityLayout) — see the interface note: a rows-only first seed blanks the edit canvas.
    content: saved?.content ?? {},
    style: saved?.style ?? {},
    customized: !!(saved && (saved.rows?.length || saved.template || saved.slots || saved.order)),
    lockedIds,
    pickerData,
    // The pinned Top Hero seed: operator overrides atop the Space's brand name / tagline (pure; buildHero).
    ...(nodePath ? { nodeLayout: ownerNodeLayout(saved) } : {}),
    ...(nodePath && envFlag('EDITOR_COLLAB') ? { collabEntityId: space.id } : {}),
    ...(nodePath && envFlag('SPACE_PAGE_DEVICE_OVERRIDES') ? { deviceSettings: true } : {}),
    hero: buildHero(space),
  }
}

/** The Space's own resolved profile-page layout for the builder, or null when the viewer cannot manage
 *  this Space (fail-safe → the builder renders nothing). */
export async function getSpaceLayoutRailData(slug: string): Promise<SpaceLayoutRailData | null> {
  const caller = await getCallerProfile()
  const viewerProfileId = caller?.id ?? null

  const space = await getVisibleSpaceBySlug(slug, viewerProfileId)
  if (!space) return null

  const { canManage } = await resolveSpaceManageAccess(space, viewerProfileId, caller?.webRole)
  return buildLayoutData(space, canManage)
}

// ── The bundled rail resolve (ADR-550) ───────────────────────────────────────────────────────────────
// The standardized Space rail mounts the Basics / Branding / Settings / Page modules + the page builder,
// each of which self-fetches through its OWN 'use server' action above — so the heavy resolve chain
// (caller → visible space → manage access → caps → extras) runs ~5 times per rail open, with no cross-
// request dedupe. The two bundled getters below (getSpaceRailCore + getSpaceRailExtras) each run that
// chain ONCE and assemble every per-module slice from the SAME pure builders the individual getters use,
// so there is zero behavior drift. Each SELF-GATES identically (returns null for a non-manager /
// non-staff viewer, the fail-safe), and each write action still re-gates on its own. The client
// SpaceRailDataProvider fetches both and distributes the slices; a module that misses the provider
// falls back to its own getter, so nothing breaks standalone.

/** One rail summary count (plus, for a metered surface, the Space's plan `tier`), keyed by surface id. */
export type SpaceSummaryValue = { count: number; tier?: string }

/** Compute EVERY rail summary count in ONE request from the already-resolved space + caps, so the summary
 *  cards read from the shared bundle instead of each self-fetching. Before this, each of the ~7 summary
 *  cards fired its OWN 'use server' getter on mount, and because a server action is a SEPARATE request the
 *  per-request cache never deduped the heavy resolve (caller → visible space → manage access → caps) — so a
 *  Space rail open ran the chain ~8 times (1 bundle + up to 7 summaries): the slow rail (ADR-550 follow-up).
 *  Here the chain is already resolved once; this adds only the per-surface function gate + the cheap count
 *  query, all in parallel. Keyed by the surface id the rail looks the card up by. Each read is FAIL-SAFE: a
 *  read that throws or is gated out yields null → the card degrades to a plain link-row (never a broken card,
 *  never a weakened gate — each summary getter still re-gates server-side when a card falls back to it). */
async function buildSummariesData(
  space: ResolvedSpaceRow,
  caps: SpaceCaps,
  staffViewing: boolean,
): Promise<Record<string, SpaceSummaryValue | null>> {
  const can = (fn: SpaceFunctionKey) => staffViewing || spaceFunctionAccess(space, fn, caps.role)
  const tier = (space.plan ?? 'free').toLowerCase()
  const safe = async <T>(run: () => Promise<T>, fallback: T): Promise<T> => {
    try {
      return await run()
    } catch {
      return fallback
    }
  }
  const [members, deals, windows, memberTiers, ticketTiers, campaigns, upcoming, codes] = await Promise.all([
    can('members') ? safe(() => listSpaceMembers(space.id), []) : null,
    can('crm') ? safe(() => getDeals(space.id), []) : null,
    can('availability') ? safe(() => listSpaceAvailability(space.id), []) : null,
    can('memberships') ? safe(() => listAllMembershipTiers(space.id), []) : null,
    can('tickets') ? safe(() => listAllTicketTiers(space.id), []) : null,
    can('email') ? safe(() => listSpaceCampaigns(space.id), []) : null,
    // The Calendar + QR boxes (ADR-846): the two consolidated boxes that gained an honest single stat.
    can('events') ? safe(() => listEventsForSpace(space.id, { upcomingOnly: true, limit: EVENT_COUNT_LIMIT }), []) : null,
    can('qr') ? safe(() => listSpaceCodes(space.id), []) : null,
  ])
  const services = readProfileData(space.preferences).offerings ?? []
  return {
    'space.people': members ? { count: members.filter((m) => m.status === 'active').length } : null,
    'space.crm': deals ? { count: deals.length, tier } : null,
    'space.services': { count: services.filter(isServiceListed).length },
    'space.comms': campaigns ? { count: campaigns.length, tier } : null,
    'space.booking': windows ? { count: windows.length } : null,
    'space.memberships': memberTiers ? { count: memberTiers.length } : null,
    'space.tickets': ticketTiers ? { count: ticketTiers.length } : null,
    // GATHERINGS, not materialised occurrences (LIVE-198 / SERIES-COUNT). listEventsForSpace now
    // carries SERIES_COLUMNS, so this is the same fold every list uses, not a second definition.
    'space.calendar': upcoming ? { count: countSeries(upcoming as SeriesRow[], { upcomingFrom: upcomingEventFloor() }) } : null,
    'space.reach': codes ? { count: codes.length, tier } : null,
  }
}

// ── The rail's TWO PHASES: fast core + slow extras (ADR-550 follow-up) ────────────────────────────────
// A single one-shot bundle getter used to resolve EVERYTHING before it returned — including the layout
// picker reads (2 queries) and every summary count (6 queries). The provider awaited the whole thing, so
// the three EDITOR sections (Identity & Branding / Info & Connect / Your Page) — which need only the pure
// basics/branding/settings/page slices off the shared resolve — were blocked on 8 queries they never read:
// the slow editor rail. Splitting the resolve in two lets the provider fetch both IN PARALLEL and unblock
// the editor sections on the fast half:
//   • CORE  — resolve chain + caps + extras, then the pure builders + the pure hero seed. No extra query,
//             so it returns as fast as any other admin rail's module. The editor sections gate on this.
//   • EXTRAS — the SLOW half: the layout picker/gate reads (the page builder seed) + the summary counts.
// Each SELF-GATES identically to the individual getters (null for a non-manager). The duplicated resolve
// chain (caller → space → access) is the same the individual getters ran and runs concurrently across the
// two, so it adds no wall-clock. The superseded one-shot getSpaceRailBundle was removed (LIVE-062) once
// the core/extras split became the only wired path.

export interface SpaceRailCore {
  basics: SpaceBasicsData
  branding: SpaceBrandingData
  settings: SpaceSettingsData
  /** Null when the Space type has no console (mirrors getSpacePageData). */
  page: SpacePageData | null
  /** The Top Hero seed (height / buttons / copy) for the Identity & Branding form; null for a staff previewer
   *  who cannot edit (mirrors buildLayoutData's canManage gate). Pure, so it rides the fast core. */
  hero: HeroEditorValues | null
  /** May the viewer change the Space's handle (LIVE-3145)? Owner, admin member or staff; the action re-checks. */
  canChangeHandle: boolean
}

/** The FAST half of the Space rail: every editor section's slice from ONE resolve, with no summary/picker
 *  query. Null when the viewer cannot manage this Space (fail-safe). Re-gates exactly like the individual
 *  getters. */
export async function getSpaceRailCore(
  slug: string,
  pageSlug?: string,
): Promise<SpaceRailCore | null> {
  const caller = await getCallerProfile()
  const viewerProfileId = caller?.id ?? null

  const space = await getVisibleSpaceBySlug(slug, viewerProfileId)
  if (!space) return null

  const { canManage, staffViewing } = await resolveSpaceManageAccess(
    space,
    viewerProfileId,
    caller?.webRole,
  )
  if (!canManage && !staffViewing) return null

  const [caps, extras] = await Promise.all([
    getSpaceCapabilities(space, viewerProfileId),
    readProfileExtras(space.id),
  ])

  return {
    basics: buildBasicsData(space, caps, staffViewing, extras),
    branding: buildBrandingData(space, caps, staffViewing, extras),
    settings: buildSettingsData(space, caps, staffViewing, extras),
    page: buildPageData(space, staffViewing, canManage, pageSlug),
    hero: canManage ? buildHero(space) : null,
    canChangeHandle: caps.isAdmin,
  }
}

export interface SpaceRailExtras {
  /** Null when the viewer is a staff previewer who cannot edit (mirrors getSpaceLayoutRailData). */
  layout: SpaceLayoutRailData | null
  /** Every rail summary card's count, keyed by surface id. A card reads its slice from here instead of
   *  self-fetching (the slow fan-out fix); a null slice means the viewer cannot use that surface. */
  summaries: Record<string, SpaceSummaryValue | null>
}

/** The SLOW half of the Space rail: the page-builder seed + every summary count, from ONE resolve. Null when
 *  the viewer cannot manage this Space (fail-safe). Fetched in parallel with the core so it never blocks the
 *  editor sections; the page builder + summary cards fill in when it lands. */
export async function getSpaceRailExtras(slug: string): Promise<SpaceRailExtras | null> {
  const caller = await getCallerProfile()
  const viewerProfileId = caller?.id ?? null

  const space = await getVisibleSpaceBySlug(slug, viewerProfileId)
  if (!space) return null

  const { canManage, staffViewing } = await resolveSpaceManageAccess(
    space,
    viewerProfileId,
    caller?.webRole,
  )
  if (!canManage && !staffViewing) return null

  const caps = await getSpaceCapabilities(space, viewerProfileId)
  const [layout, summaries] = await Promise.all([
    buildLayoutData(space, canManage),
    buildSummariesData(space, caps, staffViewing),
  ])
  return { layout, summaries }
}

// NOTE: Space Mode is a creation-time PRESET (framing/labels/pipeline seed) and is edited on the full
// `/spaces/<slug>/manage/mode` page reachable from the manage console. The rail no longer surfaces it: the
// former inline `SpaceModeModule` and the "Starter" chip (getSpaceStarterChip) were removed (ADR-527) once
// universal functions + the freeform layout editor made Mode purely a starting preset, not a rail control.

// ── Rail summary getters (Phase 2 "keep it in the rail") ─────────────────────────────────────────────
// TINY, serializable, fail-safe reads that feed the primary feature link-rows their glanceable inline
// stat (SURFACE_SUMMARIES in components/admin/modules/surface-summaries.ts). Each RE-GATES exactly like
// getSpaceBasicsData — resolveSpaceManageAccess plus (when the surface carries one) the same per-Space
// function the surface's page re-checks — and returns null when the viewer cannot manage / cannot use the
// tool, so the summary card degrades to a plain link-row (never a broken card, never a weakened gate).
// They return only a `{ count }` (or the identity strip's plain strings) — no React, no Icons, no copy;
// the singular/plural COPY lives with the client-boundary map. The Space read is React.cache()d, so these
// dedupe on the one cached row.

type ResolvedSpace = NonNullable<Awaited<ReturnType<typeof getVisibleSpaceBySlug>>>

/** Re-gate a Space for a rail summary read: manage access (fail-safe → null) plus, when the surface
 *  carries a per-Space function, the SAME `spaceFunctionAccess` check its page re-runs (a staff previewer
 *  passes, mirroring getSpaceBasicsData). Returns the cached Space row on success, else null. */
async function resolveSummarySpace(
  slug: string,
  requiredFunction: SpaceFunctionKey | null,
): Promise<ResolvedSpace | null> {
  const caller = await getCallerProfile()
  const viewerProfileId = caller?.id ?? null

  const space = await getVisibleSpaceBySlug(slug, viewerProfileId)
  if (!space) return null

  const { canManage, staffViewing } = await resolveSpaceManageAccess(
    space,
    viewerProfileId,
    caller?.webRole,
  )
  if (!canManage && !staffViewing) return null

  if (requiredFunction) {
    const caps = await getSpaceCapabilities(space, viewerProfileId)
    if (!staffViewing && !spaceFunctionAccess(space, requiredFunction, caps.role)) return null
  }
  return space
}

/** "N members" — active memberships only. Gated on manage access + the `members` function. Fail-safe. */
export async function getSpaceMembersSummary(slug: string): Promise<{ count: number } | null> {
  const space = await resolveSummarySpace(slug, 'members')
  if (!space) return null
  const members = await listSpaceMembers(space.id)
  return { count: members.filter((m) => m.status === 'active').length }
}

/** "N in your pipeline" — the Space's CRM deals. Gated on manage access + the `crm` function. The lean
 *  read (getDeals, one query) over the 4-read funnel. Returns the Space plan `tier` too, so the inline
 *  usage meter (ADR-520 P2) can place the count against the plan's allowance. Fail-safe. */
export async function getSpaceCrmSummary(slug: string): Promise<{ count: number; tier: string } | null> {
  const space = await resolveSummarySpace(slug, 'crm')
  if (!space) return null
  const deals = await getDeals(space.id)
  return { count: deals.length, tier: (space.plan ?? 'free').toLowerCase() }
}

/** "N services listed" — publicly listed storefront offerings. Gated on manage access alone (Services is
 *  FREE profile framing, `requiredFunction: null`). Reads the cached preferences blob (no extra query). */
export async function getSpaceServicesSummary(slug: string): Promise<{ count: number } | null> {
  const space = await resolveSummarySpace(slug, null)
  if (!space) return null
  const offerings = readProfileData(space.preferences).offerings ?? []
  return { count: offerings.filter(isServiceListed).length }
}

/** "N campaigns" — the Space's email campaigns. Gated on manage access + the `email` function (and
 *  listSpaceCampaigns self-gates + fails safe to []). Fail-safe. */
export async function getSpaceCampaignsSummary(slug: string): Promise<{ count: number; tier: string } | null> {
  const space = await resolveSummarySpace(slug, 'email')
  if (!space) return null
  const campaigns = await listSpaceCampaigns(space.id)
  return { count: campaigns.length, tier: (space.plan ?? 'free').toLowerCase() }
}

// ── Commerce-service snapshots (modular menu P2 · ADR-545) ───────────────────────────────────────────
// Three CHEAP single-table counts for the independent commerce panels' rail cards, each re-gated on manage
// access + the surface's own per-Space function (resolveSummarySpace) and fail-safe → null → a plain
// link-row. Only the services with a natural, cheap count get a snapshot: Booking (availability windows),
// Memberships (tiers), and Tickets (tiers). Donations (one ask), Enrollment (one program), and Check-in
// (a capture scan) carry no snapshot here — no cheap single-stat, so their panels stay plain link-rows.

/** "N booking windows" — the Space's saved weekly availability windows. Gated on manage access + the
 *  `availability` function. One list read (the SAME the Booking section loads). Fail-safe. */
export async function getSpaceBookingSummary(slug: string): Promise<{ count: number } | null> {
  const space = await resolveSummarySpace(slug, 'availability')
  if (!space) return null
  const windows = await listSpaceAvailability(space.id)
  return { count: windows.length }
}

/** "N tiers" — the Space's membership tiers. Gated on manage access + the `memberships` function. One list
 *  read (the SAME the Memberships section loads). Fail-safe. */
export async function getSpaceMembershipsSummary(slug: string): Promise<{ count: number } | null> {
  const space = await resolveSummarySpace(slug, 'memberships')
  if (!space) return null
  const tiers = await listAllMembershipTiers(space.id)
  return { count: tiers.length }
}

/** "N ticket tiers" — the Space's ticket tiers. Gated on manage access + the `tickets` function. One list
 *  read (the SAME the Tickets section loads). Fail-safe. */
export async function getSpaceTicketsSummary(slug: string): Promise<{ count: number } | null> {
  const space = await resolveSummarySpace(slug, 'tickets')
  if (!space) return null
  const tiers = await listAllTicketTiers(space.id)
  return { count: tiers.length }
}

// ── The consolidated boxes' snapshots (ADR-846) ──────────────────────────────────────────────────────
// The twelve-box menu left two boxes carrying an honest single stat that the rail was not yet showing:
// Calendar (what is coming up) and QR codes and insights (how many codes exist, the metered dimension).
// Both reuse the SAME reader their own page loads, re-gate on the box's per-Space function, and fail safe
// to null so the card degrades to a plain link row for a viewer who cannot use the tool. The other ten
// boxes are covered, or deliberately carry no stat (see components/admin/modules/surface-summaries.ts).

/** "N upcoming events" — the Space's events still ahead of now. Gated on manage access + the `events`
 *  function. Reuses listEventsForSpace (the SAME reader the Calendar console loads) with its
 *  `upcomingOnly` filter, so there is no new query. Fail-safe. */
export async function getSpaceCalendarSummary(slug: string): Promise<{ count: number } | null> {
  const space = await resolveSummarySpace(slug, 'events')
  if (!space) return null
  const upcoming = await listEventsForSpace(space.id, { upcomingOnly: true, limit: EVENT_COUNT_LIMIT })
  // The Calendar box's stat counts GATHERINGS: a weekly series is ~9 rows inside the cron's 60-day
  // horizon and one thing on the calendar (LIVE-198 / SERIES-COUNT).
  return { count: countSeries(upcoming as SeriesRow[], { upcomingFrom: upcomingEventFloor() }) }
}

/** "N codes" — the QR codes this Space has made. Gated on manage access + the `qr` function, and
 *  listSpaceCodes re-gates on canEditProfile itself and fails safe to []. Returns the Space plan `tier`
 *  too, so the card can place the count against the space_qr allowance (3 free, 500 on Business). */
export async function getSpaceQrSummary(slug: string): Promise<{ count: number; tier: string } | null> {
  const space = await resolveSummarySpace(slug, 'qr')
  if (!space) return null
  const codes = await listSpaceCodes(space.id)
  return { count: codes.length, tier: (space.plan ?? 'free').toLowerCase() }
}

// ── The Space Hub (ADR-516 Phase B) ──────────────────────────────────────────────────────────────────
// The stats bundle the Space settings/manage Hub rail shows (components/layout/admin-bar/hub-rail.tsx),
// sourced from the SAME summary reads the manage rail already runs + the Space's plan label. RE-GATES on
// manage access (resolveSummarySpace) and returns NULL for a non-manager (fail-safe → the Hub shows only
// the bank). Each function-gated tile (Members/Pipeline) drops to null when the viewer cannot use that
// tool, so the Hub shows only the stats this viewer can source. READ-ONLY.

/** The billing-plan label seam (spaces.plan → a member-facing label): the one plan label table
 *  (lib/pricing/plans.ts), so the Hub never prints a retired plan word and a Collective, Network or
 *  Non Profit Space reads as what it is (SCAN-1017). Unknown/absent plan reads "Free". */
const PLAN_LABEL: Record<string, string> = SPACE_PLAN_LABEL

export interface SpaceHubData {
  slug: string
  /** Active members, or null when the viewer cannot use the Members tool (tile dropped). */
  members: number | null
  /** CRM deals in the pipeline, or null when the viewer cannot use the CRM tool (tile dropped). */
  pipeline: number | null
  /** Publicly listed storefront offerings (free profile framing; always available to a manager). */
  services: number | null
  /** Whether the public page is published. */
  published: boolean
  /** The Space plan label (Free / Practitioner / Business / …). */
  planLabel: string
}

/** The Space Hub's stats, or null when the viewer cannot manage this Space (fail-safe). Reuses the cached
 *  Space row + the manage summary getters (React.cache dedupes the Space read across them). */
export async function getSpaceHubData(slug: string): Promise<SpaceHubData | null> {
  const space = await resolveSummarySpace(slug, null)
  if (!space) return null

  const [members, pipeline, services] = await Promise.all([
    getSpaceMembersSummary(slug),
    getSpaceCrmSummary(slug),
    getSpaceServicesSummary(slug),
  ])

  return {
    slug: space.slug,
    members: members?.count ?? null,
    pipeline: pipeline?.count ?? null,
    services: services?.count ?? null,
    published: readWebsitePublished(space.preferences),
    planLabel: PLAN_LABEL[(space.plan ?? 'free').toLowerCase()] ?? 'Free',
  }
}
