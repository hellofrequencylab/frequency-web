'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import dynamic from 'next/dynamic'
import { LayoutGrid, type LucideIcon } from 'lucide-react'
import { meetsAccess } from '@/lib/nav-areas'
import { isModuleRoute } from '@/lib/widgets/module-routes'
import { spaceModuleById } from '@/lib/admin/modules/space-modules'
import { INLINE_MODULE_IDS } from '@/components/admin/modules/module-ids'
import { SurfaceLinkRow } from '@/components/admin/modules/surface-link-row'
import { SURFACE_SUMMARIES } from '@/components/admin/modules/surface-summaries'
import { PERSONAL_MODULE_IDS, type AdminSlot } from '@/lib/admin/modules/registry'
import { SPINE_META, SPACE_GROUP_META, groupIntoTiers, tierForApp, type RailTier } from '@/lib/admin/modules/spine'
import { adminScopeFor, railArchetypeFor, type AdminScope } from '@/lib/layout/page-chrome'
import type { HubSpec } from '@/components/layout/admin-bar/hub-rail'
import type { OpenAdminBarDetail } from '@/components/admin/open-admin-bar'
import { appsForScope, lockedAppsForScope } from '@/lib/apps/for-scope'
import { mergeAppOverrides, effectiveMinRole, dropDisabledApps } from '@/lib/apps/overrides'
import { APPS } from '@/lib/apps/catalog'
import type { App, AppViewer } from '@/lib/apps/types'
import { isSpineApp } from '@/lib/apps/access'
import { usePageAdmin } from '@/components/layout/page-admin-context'
import { CONTENT_EDIT_ROUTES } from '@/lib/layout/editable-content'
import { isStaff, atLeastRole } from '@/lib/core/roles'
import { hrefForSurface, panelHrefForModuleId } from '@/lib/spaces/surface-hrefs'
import { hrefForEntitySurface } from '@/lib/admin/entity-surface-hrefs'
import { bankForScope, type BankLink } from '@/lib/admin/rail-bank'

// ── 🔴 EVERY ADMIN BODY THIS FILE CAN MOUNT IS `next/dynamic`, INCLUDING THE REGISTRY ITSELF
//    (ADR-1066 · ADR-1074 · LIVE-009) ───────────────────────────────────────────────────────────
//
// This file is reached from `app/(main)/layout.tsx` → `app-shell.tsx` → `AdminBar` → here, with no
// code-split boundary on the path, so ANY static import below is eager first-load JS on EVERY route
// in the shell — for every MEMBER, who renders none of it (`admin-bar.tsx` returns null unless the
// viewer can open the rail).
//
// dc47b89 moved the 42 CATALOG modules behind `dynamic()` and took ~1.6 MB off that path. ADR-1066
// did the same for the five bodies this file mounts BY HAND — the `allExtraItems` frozen debt
// (MENU-CONTRACT.md) plus the operator "Page" group — which are not catalog modules but sit on the
// same path at the same cost. LIVE-009 closed the last door: the REGISTRY. This file used to import
// `MODULE_COMPONENTS` statically, which put `module-map.tsx` (14.3 KB, 42 `dynamic()` loader stubs,
// and the chunk-manifest entries naming their 42 chunks) in the shell's eager graph — to answer one
// synchronous question, "does this id have an inline body". `module-ids.ts` answers that with a
// `Set<string>` and no imports; `AdminModuleBody` carries the registry behind a chunk.
//
// MEASURED on the real artifact — see `scripts/check-shell-weight.mjs`, which FAILS the build if any
// of these bodies reappears in the shell's eager chunks.
//
// ⚠️ DO NOT "TIDY" THESE BACK INTO STATIC IMPORTS. Nothing about behaviour changes: each is mounted
// exactly where it was, and `hasContent` derives from the section count below, never from whether a
// component has resolved. This is HOW the rail loads, not WHAT is in it — the menu contract is
// untouched, the `allExtraItems` row count is unchanged, and `pnpm check:menu` still passes.
//
// The assertion that fires if any of it comes back: `scripts/check-shell-weight.test.ts` →
// "the shell mounts every admin body lazily", which allows exactly three synchronous
// `@/components/admin/**` imports and lists each with its measured cost.
const LayoutEditor = dynamic(() => import('@/components/admin/page-settings/layout-editor').then((m) => m.LayoutEditor))
const EventDangerZone = dynamic(() => import('@/components/admin/modules/event-danger-zone').then((m) => m.EventDangerZone))
const CircleQuestModule = dynamic(() => import('@/components/admin/modules/circle-quest-module').then((m) => m.CircleQuestModule))
const PageContentModule = dynamic(() => import('@/components/admin/modules/page-content-module').then((m) => m.PageContentModule))
const PageSettingsModule = dynamic(() =>
  import('@/components/admin/page-settings/page-settings-module').then((m) => m.PageSettingsModule),
)
// The whole admin module REGISTRY, behind one boundary. `module-body.tsx` is the only thing on the
// SHELL's path that imports `MODULE_COMPONENTS` (the `/manage` console reaches it too, from its own
// route, which is not multiplied by every member page), so the 42 catalog module chunks are named —
// and their loader stubs parsed — only once the rail actually renders a body. Which id it renders
// still comes from the catalog via `appsForScope`; nothing about the menu moved.
const AdminModuleBody = dynamic(() =>
  import('@/components/admin/modules/module-body').then((m) => m.AdminModuleBody),
)
// The glanceable stat card a `link` surface draws instead of a plain row. Lazy for a reason the
// import list does not show: it reads `lib/pricing/feature-meters`, which pulls the WHOLE pricing
// catalog — plans, tiers, keys, beta gates — 8 modules and ~160 KB of source, onto every member
// page, to render an allowance nudge only an operator ever sees. `SurfaceLinkRow` (2 KB) and
// `SURFACE_SUMMARIES` stay static below: the rail consults the summary map SYNCHRONOUSLY to decide
// card-vs-row, so that decision must not itself be behind a chunk.
const SurfaceSummaryCard = dynamic(() =>
  import('@/components/admin/modules/surface-summary-card').then((m) => m.SurfaceSummaryCard),
)

// The SETTINGS CONTENT — the registry-selected manager modules (Page settings, Circle Quest, page
// content) plus the operator "Page" group (Layout / SEO / Status), resolved from the pathname.
// Originally extracted so the desktop drawer and mobile sheet could share one body; those two
// surfaces were unified into the AdminBar (ADMIN-RAIL Phase 2), whose body
// (components/layout/admin-bar/admin-bar-body.tsx) is now the consumer. The surface owns only
// its chrome (header / positioning); the content model is this hook.
//
// Inline-first rail (ADR-514): this hook returns a STRUCTURED model — the modules grouped into the
// 9-category spine (lib/admin/modules/spine) as a single FLAT list of `sections` the AdminBar body
// renders all at once ("everything in view"). Each app renders per its editor `render` classification:
// an `inline` config surface mounts its editor component; a `link` feature workflow draws a compact
// link-row out to its own page. The search box filters this flat list (no two-level drill-down).

// A caps-BLIND selection viewer that passes every editor App's own gate. LP4 makes the manage-module
// list CATALOG-DRIVEN (appsForScope over the App catalog) instead of a path-sniffing scope table, but
// keeps selection caps-blind — each module still self-gates server-side, and the coarse `manager`
// gate below decides whether the bar shows at all. Resolving against a viewer that holds every editor
// capability makes the resolved id set byte-for-byte the modulesForScopeKind(kind, 'sidebar') set it
// replaces (proven in lib/apps/for-scope.test.ts). Used only until the provider threads the viewer's
// REAL resolved caps (the B2 follow-up).
const SELECTION_VIEWER: AppViewer = {
  caps: new Set(
    APPS.flatMap((a) => (a.surfaces.editor && a.gate.system === 'capability' ? [a.gate.capability] : [])),
  ),
}

// The entity scope kinds — a page in one of these carries its identity through its own manage
// modules, so the generic operator "Page" group is dropped there (see useSettingsPanel). `space` joins
// them (ENTITY-MANAGEMENT / PR C): a Space profile owns its identity through its own 9-spine surfaces.
const ENTITY_KINDS: ReadonlySet<string> = new Set([
  'circle', 'hub', 'nexus', 'event', 'practice', 'channel', 'journey', 'profile', 'space',
])

/** Extract the Space slug from a `/spaces/<slug>/...` path. The rail's Space link-rows deep-link into
 *  `/spaces/<slug>/settings/*` via hrefForSurface, and the AdminBar detail carries the DB id (not the
 *  slug) on `scope.id`, so the slug is read from the live path. Null off a Space route. */
function spaceSlugFromPath(pathname: string): string | null {
  const m = pathname.match(/^\/spaces\/([^/]+)/)
  return m ? m[1] : null
}

/** Whether this path is an entity-detail scope (vs the operator `global` scope or a takeover). */
function isEntityScope(pathname: string): boolean {
  const scope = adminScopeFor(pathname)
  return !!scope && ENTITY_KINDS.has(scope.kind)
}

// The sidebar ("manage") apps for a scope, resolved from the App CATALOG (LP4 / ADR-503). Each
// self-resolves from the pathname and re-gates server-side, so caps-blind selection is safe.
function settingsAppsFor(scope: AdminScope | null, viewer: AppViewer): App[] {
  if (!scope) return []
  return appsForScope(scope, viewer, 'editor')
}

function questModuleFor(pathname: string) {
  if (adminScopeFor(pathname)?.kind === 'circle') return <CircleQuestModule />
  return null
}

/** The shared "Layout" tuner block (operator-only), parameterized by the page noun so the copy reads
 *  naturally on either a circle or an event. Rendered both in the flat `content` and the Layout
 *  drill-down category, so they never diverge. */
function layoutBlock(noun: 'circle' | 'event' | 'practice'): ReactNode {
  return (
    <div className="min-w-0">
      <div className="mb-1 flex items-center gap-2">
        <LayoutGrid className="h-4 w-4 shrink-0 text-subtle" aria-hidden />
        <span className="text-body-sm font-semibold text-text">Layout</span>
      </div>
      <p className="mb-2 text-meta text-muted">
        Choose which blocks show inside the {noun} page and their order. Tunes the page, never the app shell.
      </p>
      <LayoutEditor />
    </div>
  )
}

/** True at the lg breakpoint (>= 1024px). Lets a caller render breakpoint-specific chrome
 *  exactly once (the old drawer/sheet pair this guarded is now the unified AdminBar), so
 *  settings modules never double-mount in a hidden twin. SSR-safe: starts false, resolves
 *  on mount. */
export function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)')
    const update = () => setIsDesktop(mq.matches)
    update()
    mq.addEventListener('change', update)
    return () => mq.removeEventListener('change', update)
  }, [])
  return isDesktop
}

/** One populated spine section, rendered inline in the flattened bar (inline-first rail, ADR-514): a
 *  lightweight header (SPINE_META label + Icon) followed by that slot's nodes — inline editors and/or
 *  feature-workflow link-rows, interspersed in spine order, all in view at once. */
/** One rendered rail item — its node plus the label the section shows for it. The label is drawn ONLY
 *  when a section holds more than one node (so a single-module section reads as just its section header,
 *  never a doubled title — the "no duplicate titles" directive). Modules render flush BODY only; the
 *  section header is the single source of the title. */
/**
 * Order a section's ids so each BOX is immediately followed by the tools it owns, and stamp the
 * nesting depth the renderer indents by (ADR-846).
 *
 * The catalog expresses the five-box shape through `parent` (ADR-1432); before this, the rail flattened
 * it and an operator still saw every tool as a top-level box. Space scopes only: SPACE_MODULES is the
 * one catalog that uses `parent` (core entities consolidate by moving modules between slots instead).
 *
 * FAIL-SAFE: a child whose parent is not in this section (a different slot, or gated out for this
 * viewer) keeps its original position at depth 0 rather than disappearing. Losing a tool would be a
 * far worse failure than showing it un-nested, and gating is per-module, so this case is real.
 */
export function orderByBox(ids: string[], isSpace: boolean): { id: string; depth: number }[] {
  if (!isSpace) return ids.map((id) => ({ id, depth: 0 }))

  const present = new Set(ids)
  const parentOf = new Map<string, string>()
  for (const id of ids) {
    const parent = spaceModuleById(id)?.parent
    // Only treat it as a child when the parent is actually rendered beside it.
    if (parent && present.has(parent)) parentOf.set(id, parent)
  }

  const out: { id: string; depth: number }[] = []
  const emitted = new Set<string>()
  for (const id of ids) {
    if (parentOf.has(id)) continue // emitted under its box below
    out.push({ id, depth: 0 })
    emitted.add(id)
    for (const childId of ids) {
      if (parentOf.get(childId) === id && !emitted.has(childId)) {
        out.push({ id: childId, depth: 1 })
        emitted.add(childId)
      }
    }
  }
  // Anything left is an orphan child (parent gated out mid-pass): render it flat, never drop it.
  for (const id of ids) if (!emitted.has(id)) out.push({ id, depth: 0 })
  return out
}

export interface RailNode {
  id: string
  label: string
  node: ReactNode
  /** Nesting depth inside its section (ADR-846). 0 = a BOX; 1 = a tool the box owns, via the
   *  catalog's `parent`. The renderer indents depth 1 under the box above it, which is what turns
   *  the five-box catalog shape into five visible boxes instead of a flat list. Absent = 0. */
  depth?: number
}

export interface AdminSection {
  /** The rail band this section renders in (ADR-514 three-tier reorg): standard (inline, top) /
   *  primary (ordered by importance) / extra (under the "More" disclosure). */
  tier: RailTier
  slot: AdminSlot
  label: string
  Icon: LucideIcon
  /** The slot's rendered nodes: inline editor components, link-rows, and any folded inline extra. */
  nodes: RailNode[]
}

/** A lightweight, searchable row for the fuzzy "Search settings" filter (P1/P6 — one catalog source
 *  for browse + search). Covers ALL scoped apps (manage + page blocks). */
export interface SearchableApp {
  id: string
  label: string
  description?: string
  category: AdminSlot | 'element'
  Icon?: LucideIcon
  /** The rail band the app's section lives in (ADR-514 three-tier reorg), so a search reveal can open
   *  the "More" disclosure when the picked app is in the `extra` band before scrolling to it. */
  tier: RailTier
}

/** An attainable-but-locked row (Phase 5 / P3): an App the viewer could plausibly unlock, shown as a
 *  lock + one-line reason (+ optional CTA), NEVER a working editor. Fail-closed by construction. */
export interface LockedRow {
  id: string
  label: string
  reason: string
  cta?: { label: string; href: string }
}

/** The STRUCTURED settings model the AdminBar body renders (docs/ADMIN-RAIL.md — inline-first rail,
 *  ADR-514). A single flat, spine-ordered list of sections, everything in view; the search box filters
 *  it. No two-level drill-down. */
export interface SettingsPanelModel {
  /** Whether there is anything to render at all (each chrome hides an empty bar). */
  hasContent: boolean
  /** The populated sections, ordered by band then importance (ADR-514 three-tier reorg): standard
   *  sections first, then primary, then extra — the body renders standard + primary inline and folds
   *  the extra sections into ONE "More" disclosure at the bottom. Each is a header + its nodes. */
  sections: AdminSection[]
  /** The operator "Page" group (Layout / SEO / Status), separate from the entity spine. */
  pageGroup: ReactNode | null
  /** Every scoped app, for the fuzzy search index. */
  searchApps: SearchableApp[]
  /** Attainable-but-locked apps (Phase 5 / P3): rendered as a lock + reason, never an editor. */
  lockedApps: LockedRow[]
  /** The bottom BANK quick-links (ADR-515 uniform rail): the fixed per-scope primary areas (manage
   *  console, CRM, Insights, Billing, operator) MERGED with any `placement: 'bank'` surface, rendered as
   *  a button-grid pinned at the foot of the rail. Empty-safe; the body renders it only when non-empty. */
  bank: BankLink[]
  /** The Hub spec (ADR-516 Phase B): non-null on the `hub` archetype (a settings index or a generic
   *  content page). When set, the body renders the stats + quick-links Hub INSTEAD of inline editors (the
   *  personal editor never doubles the page's own form). Null on builder/manage archetypes. */
  hub: HubSpec | null
}

/** Resolve the settings model for the current route + viewer, shared by the desktop drawer and the
 *  mobile sheet. `hasContent` lets each chrome decide whether to render at all. */
export function useSettingsPanel(detail?: OpenAdminBarDetail): SettingsPanelModel {
  const { role, staffRole, webRole, caps: providerCaps, appOverrides } = usePageAdmin()
  const pathname = usePathname()

  // Per-scope operator overrides for this page's admin scope (docs/ADMIN-RAIL.md Phase 6). FAIL-SAFE:
  // absent ⇒ `{}` ⇒ the catalog defaults (identical to before overrides). Applied to the resolved
  // management Apps below via mergeAppOverrides (drop disabled + reorder by position) then the per-App
  // min_role render gate (reuse atLeastRole against the viewer's community role, fail-closed).
  const overrides = appOverrides ?? {}
  const applyOverrides = (list: App[]): App[] =>
    mergeAppOverrides(list, overrides).filter((a) => {
      const floor = effectiveMinRole(a.id, overrides)
      return floor == null || atLeastRole(role, floor)
    })

  // Prefer the scope the trigger already resolved (detail.scope carries the entity's DB id) over the
  // pathname; with no detail this is exactly adminScopeFor(pathname), as before.
  const rawScope = detail?.scope ?? adminScopeFor(pathname)
  // A Space scope carries its TYPE (from the Customize trigger detail) so appsForScope can resolve the
  // Space's editor Apps by `{ on:'spaceType', type }` (Space authority is SpaceRole + per-Space function,
  // not a Capability). A path-derived Space scope has no type, so the panel resolves Space Apps ONLY when
  // opened from the typed trigger — the shell's generic cog is suppressed on Space profiles anyway.
  const scope: AdminScope | null =
    rawScope && rawScope.kind === 'space' && detail?.spaceType
      ? {
          ...rawScope,
          spaceType: detail.spaceType,
          // The owner's Module Manager overrides (modular menu P3b, ADR-546b): carried on the trigger so
          // appsForScope drops hidden modules + applies the owner order for the Space rail, exactly as the
          // /manage console does. Absent ⇒ the manifest default (no hiding, catalog order).
          ...(detail.moduleMenu ? { moduleMenu: detail.moduleMenu } : {}),
        }
      : rawScope
  const isSpace = scope?.kind === 'space'
  const spaceSlug = isSpace ? spaceSlugFromPath(pathname) : null

  // What this viewer can administer: page MANAGERS (host+ / staff — each module re-gates
  // server-side) and platform OPERATORS (web_role admin/janitor, who get the page-level group).
  //
  // A claimed event host (or any per-entity editor) may be a plain community member: claiming grants
  // the per-event `event.editSettings` capability but does NOT raise their community role. The page
  // resolved that REAL authorization into `detail.caps` (it's what gates the manage page + the "Edit
  // details" button), and every module below re-gates on the capability server-side. So honor those
  // per-scope caps as management authority on a non-personal ENTITY scope — exactly as a Space owner
  // bypasses this community gate. Without it, a claimed host clears the page gate, the Edit button
  // renders, but the rail re-gates on the role ladder, finds a plain member, resolves no apps, and
  // AdminBar returns null (hasContent === false) — the button opens nothing. (bug: "edit button broke")
  const scopeCapAuthority =
    scope != null &&
    scope.kind !== 'global' &&
    scope.kind !== 'profile' &&
    (detail?.caps?.length ?? 0) > 0
  const manager = meetsAccess('host', role) || staffRole != null || scopeCapAuthority
  const isOperator = isStaff(webRole)

  // The viewer for catalog selection. Precedence (docs/ADMIN-RAIL.md Phase 1):
  //   1. detail.caps — the page resolved the REAL caps for this scope.
  //   2. providerCaps on the GLOBAL scope only — the shell threads getGlobalCapabilities().
  //   3. SELECTION_VIEWER — the caps-blind fallback reproducing the prior modulesForScopeKind set.
  const viewer: AppViewer = detail?.caps
    ? { caps: new Set(detail.caps) }
    : isSpace
      ? // A Space carries NO community caps; its editor Apps gate on the per-Space functions the trigger
        // resolved (spaceFunctionAccess over the viewer's space role, staff preview seeing all). The
        // always-on floor (Basics / Page / Mode / Services / Danger, gate 'none') shows regardless, so the
        // owner never opens an empty rail (the fail-safe).
        { caps: new Set(), canUseSpaceFn: (fn) => (detail?.spaceFns ?? []).includes(fn) }
      : providerCaps && scope?.kind === 'global'
        ? { caps: providerCaps }
        : SELECTION_VIEWER

  // Any signed-in viewer (role != null; a visitor preview is null, matching that preview). The
  // personal "You" set makes the editor set non-empty for every authed member → the bar is always
  // available (ADMIN-RAIL.md Phase 4). Fail-closed: signed-out ⇒ role null ⇒ no personal apps.
  const authed = role != null

  // ── ADR-516 Phase B: the rail ARCHETYPE (page shape), the second axis beside scope. ──
  //   • 'hub'     — a settings index or a generic content page: render the stats + quick-links Hub, NO
  //                 inline editors (fixes A/B/C — the profile editor no longer paints on /settings or a
  //                 random page, and /settings/profile no longer doubles its own ProfileForm).
  //   • 'builder' — the member's own profile / a Space profile root: inline editors DO mount.
  //   • 'manage'  — an entity-detail scope: that entity's inline editors mount.
  const archetype = railArchetypeFor(pathname)
  const isHub = archetype === 'hub'

  // The personal "You" set belongs ONLY to the member's own global/profile context (fix E): it must NOT
  // be injected onto a non-global entity scope (a Space Customize rail, a circle/event page, …), where
  // the rail is that entity's own management surface. `profile` counts as personal context — a member's
  // own /people/<handle> is where their Profile/Spotlight/Layout editors belong.
  const personalContext = scope?.kind === 'global' || scope?.kind === 'profile'

  // Personal "You" apps — global-scope, member-level; a member's OWN account settings. Resolved
  // INDEPENDENT of the page scope (they are the same on every page) and caps-blind via
  // SELECTION_VIEWER (each self-gates + re-checks server-side, exactly like the manage modules).
  const personalGlobalApps =
    authed && personalContext
      ? appsForScope({ kind: 'global' }, SELECTION_VIEWER, 'editor').filter((a) => PERSONAL_MODULE_IDS.has(a.id))
      : []
  // Honor operator App-overrides on the personal set too. Previously the personal apps skipped
  // applyOverrides entirely, and since they are the ONLY editable App set at global scope, the global
  // App-overrides manager (/admin/page-layout/apps, which defaults to scope=global) was a complete
  // no-op: disable / reorder / min_role changes saved and badged "Override", but nothing changed for
  // any viewer. At global scope `appOverrides` are the global rows these personal apps belong to, so
  // the whole overlay applies. On any other scope the shell's map already carries every global
  // DISABLE (resolveScopeAppOverrides, LIVE-686), so only the disable applies here: an App off for
  // everyone is off on /people/<handle> too, while a global reorder or role floor stays global.
  const personalApps =
    scope?.kind === 'global' ? applyOverrides(personalGlobalApps) : dropDisabledApps(personalGlobalApps, overrides)

  // The management (page-scoped) editor apps, with any personal app filtered out so the global
  // scope's personal set never doubles as a management category on a global-scope page. Operator
  // overrides (Phase 6) are applied here: disabled Apps drop, `position` reorders, and the per-App
  // min_role floor gates against the viewer's role (no-op today until overrides are threaded + saved).
  // Space bypasses the community `manager` gate: a Space owner may be a plain community member, so its
  // authority is the SpaceRole ladder (encoded in the trigger's spaceFns + the always-on floor), not the
  // host+/staff community gate. The Customize trigger is owner-gated at the source, and each surface's
  // sub-page re-checks its own gate server-side. Space Apps are never personal, so no PERSONAL filter.
  const mgmtApps = isSpace
    ? applyOverrides(settingsAppsFor(scope, viewer))
    : manager
      ? applyOverrides(settingsAppsFor(scope, viewer).filter((a) => !PERSONAL_MODULE_IDS.has(a.id)))
      : []
  // Personal first, then management — groupIntoTiers keeps personal "You" leading each band (personal-
  // before-management is a sort tiebreak), so the "You" section heads its tier above the management spine.
  const apps = [...personalApps, ...mgmtApps]
  const appById = new Map(apps.map((a) => [a.id, a]))

  // ── ADR-515 uniform rail: split the resolved apps by the `placement` axis. `inline` (the default)
  //    feeds the existing section / nodeForApp BODY path (unchanged); `bank` promotes the surface into the
  //    bottom bank button-grid instead. Nothing is tagged `bank` yet (later phases opt surfaces in), so
  //    `bankSurfaceApps` is empty and the body path is byte-for-byte as before — the change is non-breaking.
  const isBankPlacement = (a: App) => a.surfaces.editor?.placement === 'bank'
  // ── ADR-516 Phase B: the per-module SURFACE predicate. An inline editor mounts only where its subject
  //    lives. A module with no predicate keeps today's behavior (anywhere its scope matches) — so the
  //    scope-gated management editors (mgmtApps) are UNTOUCHED; only the personal "You" set carries a
  //    predicate, so a member's Profile/Spotlight/Layout mount on their profile page (+ /settings/profile)
  //    and nowhere else. On the `hub` archetype NO inline editor mounts at all (the Hub replaces them). ──
  const surfacesMatch = (a: App): boolean => {
    const surfaces = a.surfaces.editor?.surfaces
    if (!surfaces || surfaces.length === 0) return true
    return surfaces.some((re) => re.test(pathname))
  }
  const inlineApps = apps.filter(isSpineApp).filter((a) => {
    if (isBankPlacement(a)) return false
    if (!surfacesMatch(a)) return false
    // The Hub shows stats, never an inline PERSONAL editor. The surface predicate already drops the
    // personal editors on most hub pages (they only match /people/* + /settings/profile); this also
    // drops them on /settings/profile (fix C — the page body IS the ProfileForm there). Operator
    // page-management (contentModule / the Page group below) is separate and survives on content hubs.
    if (isHub && PERSONAL_MODULE_IDS.has(a.id)) return false
    return true
  })
  const bankSurfaceApps = apps.filter(isBankPlacement)

  // The core-entity href maps are URL-slug-keyed, but an OpenAdminBarButton carries the entity's DB
  // id on `scope.id` (the slug≠id detail contract), so `/{section}/<uuid>/crm` would 404. Read the
  // slug from the LIVE PATH (adminScopeFor's id IS the URL segment; spaceSlug for a Space) and build
  // ONE slug-corrected scope that BOTH the link-row/summary-card hrefs (nodeForApp below) and the
  // bottom bank resolve through. Global/profile scopes have no path slug and pass through unchanged.
  const pathSlug: string | null = spaceSlug ?? adminScopeFor(pathname)?.id ?? null
  const slugScope: AdminScope | null = scope && pathSlug ? { ...scope, id: pathSlug } : scope

  // THE single render decision point (inline-first rail, ADR-514). Per app, branch on its editor
  // `render` classification, NOT on the entity kind: a `link` surface is a feature workflow drawn as a
  // compact link-row OUT to its own page; an `inline` surface mounts its editor component in the bar.
  // This lets a Space mix inline config editors (Basics / Mode / Page) with link-rows (Members / CRM /
  // Offerings / …). Each inline module self-gates server-side and renders null when unauthorized.
  // ORTHOGONAL to the three-tier axis below: `render` decides inline-vs-link; `tier` decides the band.
  const nodeForApp = (id: string): ReactNode | null => {
    const app = appById.get(id)
    if (!app) return null
    if (app.surfaces.editor?.render === 'link') {
      // Space link-rows resolve their href via panelHrefForModuleId (modular menu P3b, ADR-546b): the rail
      // now renders Space rows from the module manifest, so a row carries the MODULE id. A module with an
      // on-page panel (Members / CRM / Store / QR / Email / Billing + the six commerce services) opens
      // `/spaces/<slug>?panel=<id>` so it renders in the profile body without navigating away (the Stage-D5
      // no-regression); every other module (Insights) falls through to its deep route; Danger has no panel
      // + no deepLink and falls back to the /manage console, so every row is a working link. Core/personal
      // link surfaces resolve via hrefForEntitySurface (ADR-514 Phase C/D): the personal "You" feature
      // workflows (Account and privacy, Billing) → their /settings/* page, and the core-entity
      // communication modules (*.crm, ADR-827) → their /crm pages — resolved through the SLUG-corrected
      // scope (slugScope above), because a detail page's scope.id is the DB id, not the URL slug. An
      // unresolved href draws nothing (fail-safe).
      const href = spaceSlug
        ? panelHrefForModuleId(id, spaceSlug) ?? `/spaces/${spaceSlug}/manage`
        : hrefForEntitySurface(id, slugScope)
      if (!href) return null
      // "Keep it in the rail" (Phase 2, ADR-514): a link surface with a glanceable stat draws a compact
      // SUMMARY CARD (inline count + a "View more" affordance into its page); every other link surface —
      // and any surface whose getter fails / is unpermitted (the card degrades internally) — draws the
      // plain link-row. Data-driven + fail-safe: a card IFF SURFACE_SUMMARIES[id] exists.
      const summary = SURFACE_SUMMARIES[id]
      return summary ? (
        <SurfaceSummaryCard key={id} app={app} href={href} entry={summary} surfaceId={id} />
      ) : (
        <SurfaceLinkRow key={id} app={app} href={href} />
      )
    }
    // An `inline` surface renders the body registered for its id. The membership test is
    // synchronous (it decides whether this section gets a node at all, and so whether the section
    // exists); the BODY is not, and arrives with the rail. Identical to the previous
    // `MODULE_COMPONENTS[id] ?? null` branch — `module-map.test.ts` holds the two sets equal.
    return INLINE_MODULE_IDS.has(id) ? <AdminModuleBody key={id} id={id} /> : null
  }

  const isCircle = manager && adminScopeFor(pathname)?.kind === 'circle'
  const questModule = manager ? questModuleFor(pathname) : null
  // The full page-content editor (title / description / hero / CTA). ADMIN routes are excluded.
  const contentModule =
    manager &&
    !pathname.startsWith('/admin') &&
    (CONTENT_EDIT_ROUTES as readonly string[]).includes(pathname) &&
    meetsAccess('admin', role) ? (
      <PageContentModule />
    ) : null

  // The generic "Page" group is for operator CONTENT pages. An entity-detail page owns its identity
  // through its OWN settings block above, so the generic group is dropped on every entity scope.
  const entityScope = isEntityScope(pathname)
  // Fix D (ADR-516 Phase B): the Page group is nonsensical on a SETTINGS hub — the member settings tree
  // (/settings*) and a Space's settings/manage console — so it is suppressed there. It still shows for
  // operators on a real CONTENT hub (a browse index, /feed, …), which is also a `hub` archetype.
  const isSettingsHub = isHub && (scope?.kind === 'space' || /^\/settings(?:$|\/)/.test(pathname))
  const showPageSettings = isOperator && !entityScope && !isSettingsHub

  // Module-driven detail pages (circle / event) get the Layout / template chooser. De-operatorized
  // (ADR-515): gated on the ENTITY EDIT capability (the owner sees it), NOT the staff `isOperator` axis,
  // so the template chooser is a guaranteed owner-visible section on the scopes that have one. The
  // `isModuleRoute` guard stays (the page must render <PageModules> for its blocks to be real).
  const showCircleLayout = isCircle && isModuleRoute(pathname) && viewer.caps.has('circle.editSettings')
  const isEvent = manager && adminScopeFor(pathname)?.kind === 'event'
  // The event page LAYOUT editor (block / row-template customizer) is an OPERATOR tool, not a host
  // one: a regular event host keeps the field editors but must NOT see the layout builder. So unlike
  // circle/practice above, the event Layout is ALSO gated on the staff `isOperator` (web_role
  // admin/janitor) axis, on top of the owner edit capability. (savePageLayout re-checks server-side.)
  const showEventLayout =
    isEvent && isOperator && isModuleRoute(pathname) && viewer.caps.has('event.editSettings')
  // The practice detail page IS <PageModules>-driven (ADR-116: stats · intro · guide · tags · used-in),
  // shared across every /practices/<id> via the '/practices/*' scope — so a REAL LayoutEditor applies, just
  // like circle/event. De-operatorized the same way (ADR-515 Phase 5): owner-visible, gated on the ENTITY
  // EDIT capability (practice.editSettings) behind the isModuleRoute guard, NOT the staff isOperator axis.
  const isPractice = manager && adminScopeFor(pathname)?.kind === 'practice'
  const showPracticeLayout = isPractice && isModuleRoute(pathname) && viewer.caps.has('practice.editSettings')

  // ── Inline extras, folded into their natural spine slot (quest→engage, layout→layout,
  //    event danger→danger, page-content→basics), each pinned to a rail band (ADR-514 three-tier reorg):
  //    page-content is identity (standard); quest + the Layout tuner are management features (primary);
  //    the event Danger zone is destructive (extra, under "More"). A synthetic priority (90) sorts each
  //    extra after the real apps of its slot. ──
  const questBlock: ReactNode = questModule ? <div className="min-w-0">{questModule}</div> : null
  const contentBlock: ReactNode = contentModule ? <div className="min-w-0">{contentModule}</div> : null
  const circleLayoutNode: ReactNode = showCircleLayout ? layoutBlock('circle') : null
  const eventLayoutNode: ReactNode = showEventLayout ? layoutBlock('event') : null
  const practiceLayoutNode: ReactNode = showPracticeLayout ? layoutBlock('practice') : null
  const dangerBlock: ReactNode = isEvent ? (
    <div className="min-w-0">
      <EventDangerZone />
    </div>
  ) : null

  const allExtraItems: { slot: AdminSlot; tier: RailTier; priority: number; node: ReactNode; label: string }[] = [
    { slot: 'engage', tier: 'primary', priority: 90, node: questBlock, label: 'Circle Quest' },
    { slot: 'basics', tier: 'standard', priority: 90, node: contentBlock, label: 'Page content' },
    { slot: 'layout', tier: 'primary', priority: 90, node: circleLayoutNode, label: 'Layout' },
    { slot: 'layout', tier: 'primary', priority: 90, node: eventLayoutNode, label: 'Layout' },
    { slot: 'layout', tier: 'primary', priority: 90, node: practiceLayoutNode, label: 'Layout' },
    { slot: 'danger', tier: 'extra', priority: 99, node: dangerBlock, label: 'Danger zone' },
  ]
  const extraItems = allExtraItems.filter((x) => x.node != null)

  // ── The three-tier sections (ADR-514 three-tier reorg). Every editor app + folded extra becomes a
  //    tier-tagged rail item; groupIntoTiers partitions them into STANDARD (inline, top) → PRIMARY
  //    (ordered by importance) → EXTRA (under "More"), and within each band orders by priority with
  //    personal "You" leading. Each populated (tier, slot) pair is one section (a SPINE_META header +
  //    its nodes). The (tier, slot) key stays unique even when a slot spans bands (personal "You"
  //    splits Profile→standard, Appearance→primary, Billing→extra). Node ids resolve through nodeById. ──
  interface RailItem {
    id: string
    category: AdminSlot | 'element'
    tier?: RailTier
    priority?: number
    personal?: boolean
  }
  const railItems: RailItem[] = []
  const nodeById = new Map<string, ReactNode>()
  const labelById = new Map<string, string>()
  for (const app of inlineApps) {
    const node = nodeForApp(app.id)
    if (node == null) continue
    nodeById.set(app.id, node)
    labelById.set(app.id, app.label)
    railItems.push({
      id: app.id,
      category: app.category,
      tier: app.surfaces.editor?.tier,
      priority: app.surfaces.editor?.priority ?? app.surfaces.editor?.order,
      personal: PERSONAL_MODULE_IDS.has(app.id),
    })
  }
  extraItems.forEach((x, i) => {
    const id = `extra:${x.slot}:${i}`
    nodeById.set(id, <div key={id}>{x.node}</div>)
    labelById.set(id, x.label)
    railItems.push({ id, category: x.slot, tier: x.tier, priority: x.priority, personal: false })
  })

  const sections: AdminSection[] = groupIntoTiers(railItems).map((g) => {
    // The Space menu regroup (ADR-520): a Space relabels each spine-slot section into its member-facing
    // GROUP header (Identity · Page · Audience · Offerings & money · Reach · Growth · Danger) via the
    // per-scope SPACE_GROUP_META. Every OTHER scope keeps its SPINE_META header untouched.
    const meta = (isSpace ? SPACE_GROUP_META[g.slot] : undefined) ?? SPINE_META[g.slot]
    return {
      tier: g.tier,
      slot: g.slot,
      label: meta.label,
      Icon: meta.Icon,
      nodes: orderByBox(g.appIds, isSpace).flatMap(({ id, depth }) => {
        const node = nodeById.get(id)
        return node != null ? [{ id, label: labelById.get(id) ?? '', node, depth }] : []
      }),
    }
  })

  // The operator "Page" group — rendered below the sections, set apart by a hairline. Suppressed on
  // every entity scope (an entity owns its identity through its own sections above).
  const pageGroup: ReactNode = showPageSettings ? <PageSettingsModule hideBasics={!!contentModule} /> : null

  // ── Phase 5 (P3): attainable-but-locked management apps for this scope + REAL viewer — an App the
  //    viewer can't act on yet but could plausibly unlock (a plan-gated Space function). Rendered as a
  //    lock + reason, never an editor; personal apps are caps-gated and so are never attainable-locked.
  //    Empty over the live catalog today (no gate opts in), so this never falsely lights or crowds the
  //    bar — it wires the render pattern fail-safely (docs/ADMIN-RAIL.md Phase 5). ──
  // RETIRED for a Space (ADR-517 universal functions · ADR-520): under universal Space functions nothing
  // is locked for a Space, and the monetization model is metered usage, not feature locks — so a Space
  // surface must NEVER render as a lock/unlock band. The lock path stays for the personal / core-entity
  // axis (a plan-gated capability there), where an attainable gate can still exist. Empty over the live
  // catalog today regardless, but this makes the "no lock on a Space" rule explicit + fail-safe.
  const lockedApps: LockedRow[] = authed && !isSpace
    ? lockedAppsForScope(scope, viewer).map((l) => ({
        id: l.app.id,
        label: l.app.label,
        reason: l.reason,
        ...(l.cta ? { cta: l.cta } : {}),
      }))
    : []

  // ── ADR-516 Phase B: the Hub spec. On the `hub` archetype the body renders a stats + quick-links Hub
  //    (member or Space) instead of inline editors. Member Hub on a global-scope hub (settings tree or a
  //    generic content page); Space Hub on a Space settings/manage console. Null on builder/manage, and
  //    for a signed-out viewer (fail-safe). The Hub self-fetches its stats through read-gated getters. ──
  const hub: HubSpec | null =
    isHub && authed
      ? scope?.kind === 'space' && spaceSlug
        ? { kind: 'space', slug: spaceSlug }
        : scope?.kind === 'global'
          ? { kind: 'member' }
          : null
      : null

  const hasContent = sections.length > 0 || !!pageGroup || !!hub

  // Every scoped app (personal + manage + page blocks), mapped to a lightweight search row (P1/P6).
  const searchApps: SearchableApp[] = [
    ...personalApps,
    ...(manager || isOperator || isSpace
      ? applyOverrides(
          // `isSpineApp` drops the operator NAV lane (ADR-848): those declare the `global` scope, so
          // an unqualified appsForScope on the operator scope returns them, but they are pages to
          // navigate to rather than editors to search for in this rail.
          appsForScope(scope, viewer).filter(isSpineApp).filter((a) => !PERSONAL_MODULE_IDS.has(a.id)),
        )
      : []),
  ]
    .filter(isSpineApp)
    .map((a) => ({
    id: a.id,
    label: a.label,
    description: a.description,
    category: a.category,
    Icon: a.surfaces.editor?.Icon,
    // The band the app's section lives in (fail-safe defaults), so a search reveal opens "More" when
    // the picked app is in the `extra` band before scrolling to it (ADR-514 three-tier reorg).
    tier: tierForApp({ category: a.category, tier: a.surfaces.editor?.tier }),
  }))

  // ── ADR-515 uniform rail: the bottom BANK. The FIXED per-scope quick-links (bankForScope) merged with
  //    any `placement: 'bank'` surface, resolved to its href via the same maps the body uses (Space →
  //    hrefForSurface; core/personal → hrefForEntitySurface). Empty-safe; nothing is tagged `bank` yet, so
  //    `bankSurfaceLinks` is empty and the bank is purely the fixed per-scope areas (additive, non-breaking).
  // The bank's console/settings hrefs are URL-slug-keyed too, so they resolve through the SAME
  // slug-corrected scope (slugScope, hoisted above nodeForApp) the link-rows use.
  const bankSurfaceLinks: BankLink[] = bankSurfaceApps.flatMap((a) => {
    const Icon = a.surfaces.editor?.Icon
    if (!Icon) return []
    const href = spaceSlug ? hrefForSurface(a.id, spaceSlug) : hrefForEntitySurface(a.id, slugScope)
    return href ? [{ label: a.label, icon: Icon, href }] : []
  })
  const bank: BankLink[] = bankForScope(scope, { isStaff: isOperator }, bankSurfaceLinks, pathSlug)

  if (!hasContent) {
    return { hasContent: false, sections: [], pageGroup: null, searchApps: [], lockedApps: [], bank, hub: null }
  }

  return { hasContent: true, sections, pageGroup, searchApps, lockedApps, bank, hub }
}
