import Link from 'next/link'
import { ArrowRight, Compass, SlidersHorizontal, Sparkles, Trash2 } from 'lucide-react'
import { SectionHeader } from '@/components/ui/section-header'
import { GateNotice } from '@/components/ui/gate-notice'
import { DangerDelete } from '@/components/admin/danger-delete'
import { deleteSpace } from '@/lib/spaces/provision'
import type { SpaceModule } from '@/lib/admin/modules/space-modules'
import type { AdminSlot } from '@/lib/admin/modules/registry'
import { SPACE_HUB_SECTIONS, SPACE_HUB_GROUPS, groupForCard, sectionForModule, type SpaceHubSection } from '@/lib/admin/modules/space-hub'
import type { SpaceFunctionKey } from '@/lib/spaces/functions'
import { hrefForSurface, panelHrefForModule } from '@/lib/spaces/surface-hrefs'

// hrefForSurface was LIFTED to the pure lib module (lib/spaces/surface-hrefs.ts) so the client-side
// admin rail's Space link-rows (components/layout/settings-panel.tsx) can reuse the SAME map without
// dragging this Server Component's server deps (deleteSpace, DangerDelete) into the client bundle.
// Re-exported so every existing caller keeps importing it from './console' unchanged.
export { hrefForSurface }

// The render boundary for the Space owner console (ADR-441 EM1-3; MODULAR-MENU.md — P1, ADR-544). The page
// (an RSC) resolves the Space + gates server-side and hands this the gated MODULE manifest (P0's
// SPACE_MODULES, resolved by spaceModuleManifest + the authoritative canUse gate) plus the Mode emphasis
// list; this layer GROUPS the flat manifest into scannable clusters and binds each module to its on-page
// panel (Stage-D5 `?panel=` behavior, preserved) or its deep-editing route. P1 renders the SPACE menu from
// the module manifest instead of the legacy space surface spine (retired in P4, ADR-547), so the SERVICE
// SPLIT (7 independent
// commerce modules: Booking / Memberships / Donations / Enrollment / Tickets / Check in / Store) and the
// CRM CONSOLIDATION (one CRM module absorbing Vera autonomy + Pipeline) go live in the console. No feature
// is rebuilt: every section is a link into a working panel or sub-page.
//
// DESIGN:
//   • Identity LEADS, always, at the top — never demoted below the mode-emphasized modules (the bug the
//     old emphasis-reorder caused: it promoted bookings/CRM above the space's own identity).
//   • The console clusters by module SLOT into the SAME 7 member-facing groups the admin rail uses
//     (ADR-520, via the shared SPACE_GROUP_META): Identity · Page · Audience · Offerings & money · Reach ·
//     Growth · Danger — each a titled cluster of compact rows with the module's own icon.
//   • Mode is a SECONDARY signal: a module a Mode emphasizes gets a quiet "Suggested for your mode" tag
//     and sorts first WITHIN its group. Nothing is dropped; every gated module still appears.
//
// This is a Server Component (no client state needed): the sections are links, and the one interactive
// control (Danger's delete) is the existing client <DangerDelete> rendered with a bound server action.

// ── Grouping (pure metadata) ─────────────────────────────────────────────────────────────────────────
//
// The hub renders the module manifest into the browse categories (lib/admin/modules/space-hub.ts):
// Resonance · Marketing · Offerings & Money · Content & Programs, plus the Profile & Settings tab, which
// is the one door to a Space's settings. `groupForModule` below is the LEGACY 7-slot console grouping, retained only for the drift-guard
// tests + any caller that still reads the coarse spine slot; the live hub uses `sectionForModule`.

/**
 * The legacy console group a module clusters into (PURE). Superseded for rendering by `sectionForModule`
 * (space-hub.ts), but kept for the console drift-guard tests. Folds the finer engineering spine slots:
 * Practices/Journeys/Airwaves → `place`; Page/Settings → `basics`; Email → `reach`; Billing → `insights`.
 */
export function groupForModule(module: SpaceModule): AdminSlot {
  if (module.id === 'space.practices' || module.id === 'space.journeys' || module.id === 'space.airwaves') {
    return 'place' // the Content cluster
  }
  switch (module.slot) {
    case 'safety':
    case 'layout':
      return 'basics'
    case 'comms':
      return 'reach'
    case 'billing':
      return 'insights'
    default:
      return module.slot
  }
}

/** The per-Space FUNCTION a module gates on, or null for an always-on shell module (Identity / Page /
 *  Settings / Store / Danger). The single seam Mode emphasis reads. PURE. */
function functionForModule(module: SpaceModule): SpaceFunctionKey | null {
  return module.gate.kind === 'feature' ? module.gate.fn : null
}

/**
 * Is this module SUGGESTED by the Space's Mode? A module whose gate function appears in the Mode's
 * emphasis list gets the quiet "Suggested for your mode" tag and sorts first within its group. An
 * always-on module (no gate function) is never tagged. PURE, so the page can test it.
 */
export function isSuggestedByMode(
  module: SpaceModule,
  emphasis: readonly SpaceFunctionKey[],
): boolean {
  const fn = functionForModule(module)
  return fn !== null && emphasis.includes(fn)
}

/**
 * Order modules WITHIN a single group by Mode emphasis: a module the Mode emphasizes sorts ahead of one it
 * does not, ties keep their incoming (catalog) order via a stable sort. This is the ONLY place Mode
 * touches order — it reorders within a group, never across groups, so the Space group can never be
 * demoted below a mode-emphasized module. PURE.
 */
export function orderWithinGroupByEmphasis(
  modules: SpaceModule[],
  emphasis: readonly SpaceFunctionKey[],
): SpaceModule[] {
  if (emphasis.length === 0) return modules
  const rank = (m: SpaceModule): number => {
    const fn = functionForModule(m)
    if (!fn) return Number.MAX_SAFE_INTEGER
    const i = emphasis.indexOf(fn)
    return i === -1 ? Number.MAX_SAFE_INTEGER : i
  }
  return modules
    .map((m, idx) => ({ m, idx }))
    .sort((a, b) => {
      const ra = rank(a.m)
      const rb = rank(b.m)
      if (ra !== rb) return ra - rb
      return a.idx - b.idx
    })
    .map((w) => w.m)
}

// ── Open access during the beta grace window (ADR-1195) ──────────────────────────────────────────────
//
// Every card on this console used to wear an Included / Freemium / Premium pill (ADR-782) with its
// free-tier cap as a sublabel (ADR-784), and those were ACCURATE: `billing_live` was on with NO grace
// window configured (`beta_grace.until` was an explicit null), so `featureGatesLive()` was true and the
// caps in feature-meters.ts were biting on all 16 free Spaces. The badges were not previewing a wall.
// They were labelling a live one, on a console whose job is to help someone run their business.
//
// The owner's answer was to move the product, not the copy: `beta_grace` now runs to 2026-10-01, so the
// gates stand down through September and every tool on this board really is open. The pills come off
// because there is no longer a tier to report, and ONE notice takes their place.
//
// 🔴 THE NOTICE IS BOUND TO THE SWITCH IT DESCRIBES, which is the whole point of this shape. Its date is
// formatted from `beta_grace` (lib/pricing/beta-notice.ts betaStartLabel, resolved in manage-board.tsx
// via betaWindow()) and it renders ONLY while that window is open. It cannot outlive its own truth: on
// the day the gates begin to bite the notice is gone, in the same read, without a deploy. A static
// "everything is free" line would have been true this month and a broken promise the next, which is
// exactly the failure this ADR is about — a console asserting a pricing state nothing checked.
//
// The manifest KEEPS `access` + `freeNote` (lib/admin/modules/space-modules.ts) and their tests keep them
// honest against the real cap constants. They are what the badges come BACK from when the window closes.
//
// ⚠️ ONE CAP IS NOT IN THE WINDOW, AND IT IS WHY `CARD_SECTIONS` EXCLUDES MARKETING. The QR ladder
// (lib/qr/space-codes.ts) deliberately does NOT route through featureGatesLive() — "routing it through
// featureGatesLive() would turn a live limit OFF, which is a regression dressed as a refactor" — so 3
// codes on free bites TODAY, grace window or not. QR lives on the Marketing tab, which carries no
// notice, so "nothing here is capped" is true on all four tabs that DO carry it. That is a fact about
// the tab split, not a happy accident: adding Marketing to CARD_SECTIONS would put a no-caps promise
// directly above a capped tool, so console.test.ts fails if anyone does.

/** The open-access notice for a console board, shown only while the beta grace window is open.
 *
 *  PRESENTATION-NEUTRAL (ADR-018): the date arrives as a formatted label, resolved server-side from the
 *  operator's own `beta_grace` window. This component writes no date and knows no window. Composes the
 *  kit's `preview` gate vocabulary (components/ui/gate-notice.tsx) rather than inventing a second notice
 *  frame, so the console speaks the same beta voice as every other surface.
 *
 *  Copy runs the CONTENT-VOICE §10 checklist: plain sentences, no em dashes, and the cost named beside
 *  the gift. What it promises is the notice period and the list of changes, both of which we control,
 *  rather than a price that is not set. */
function BetaAccessNotice({ endsLabel }: { endsLabel: string }) {
  return (
    <GateNotice kind="preview" title={`Everything is open until ${endsLabel}`}>
      <p className="leading-relaxed">
        Every tool on this page is switched on for your Space. Nothing here is capped, there is nothing
        to buy, and we never take a cut of what your own people pay you.
      </p>
      <p className="leading-relaxed">
        After {endsLabel}, some tools move onto plans: a free tier for everyday work, and a paid step
        that lifts the limits. Our aim is to back every business here, not to price you out of one. You
        will get a clear list of what changes, well before it changes.
      </p>
    </GateNotice>
  )
}

// ── Rows ─────────────────────────────────────────────────────────────────────────────────────────────
//
// The console is a DENSE, CONSOLIDATED board: compact one-line link ROWS (icon + label, no per-card
// description, no per-group blurb) laid out in tight titled groups across a multi-column grid, so the
// whole console fits WITHOUT the page scrolling. Each row opens the module's on-page panel (or its deep
// route); only the presentation is tightened. The `desc` rides in the row's title (hover) tooltip. A card
// with sub-modules (`parent`) renders them as nested sub-rows beneath it, so one surface = one card.

/** One module as a compact tappable ROW into its panel / sub-page: a small icon tile + the label (one
 *  line), an optional "Suggested" dot, and a quiet open chevron. The full description rides in the title
 *  attribute. */
function SectionRow({
  module,
  href,
  suggested,
  nested = false,
  children,
}: {
  module: SpaceModule
  href: string
  suggested: boolean
  /** A sub-module row (rendered under its parent card): indented, lighter, smaller icon tile. */
  nested?: boolean
  /** Nested sub-module rows, rendered in a sub-list beneath this card (a card with `parent` children). */
  children?: React.ReactNode
}) {
  const Icon = module.Icon
  return (
    <li className={nested ? 'ml-3.5 border-l border-border pl-2.5' : undefined}>
      <Link
        href={href}
        title={module.desc}
        data-console-row
        className={`group flex tap-target items-center gap-2.5 rounded-control border border-border lift-1 outline-none transition-colors hover:border-border-strong hover:bg-surface-elevated focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas motion-reduce:transition-none ${nested ? 'bg-surface/60 px-2 py-1.5' : 'bg-surface px-2.5 py-2'}`}
      >
        <span className={`flex shrink-0 items-center justify-center rounded-md bg-primary-bg text-primary-strong ${nested ? 'h-6 w-6' : 'h-7 w-7'}`}>
          <Icon className={nested ? 'h-3 w-3' : 'h-3.5 w-3.5'} aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className={`block truncate font-medium text-text ${nested ? 'text-meta' : 'text-body-sm'}`}>{module.label}</span>
          {/* The description, where there is no hover to reveal the title tooltip (LIVE-704). A pointer
              reads it from `title` and keeps the dense one-line row; a thumb gets it as a quiet second
              line, since a tooltip that needs a hover is not there at all on a phone. */}
          <span data-console-row-desc className="hidden truncate text-2xs text-muted pointer-coarse:block">
            {module.desc}
          </span>
        </span>
        {suggested && (
          <span
            className="inline-flex shrink-0 items-center gap-1 rounded-pill bg-primary-bg px-1.5 py-0.5 text-2xs font-semibold text-primary-strong"
            title="Suggested for your mode"
          >
            <Sparkles className="h-3 w-3" aria-hidden />
            <span className="sr-only">Suggested for your mode</span>
          </span>
        )}
        <ArrowRight
          className="h-3.5 w-3.5 shrink-0 text-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-primary-strong motion-reduce:transition-none"
          aria-hidden
        />
      </Link>
      {children ? <ul className="mt-1.5 space-y-1.5">{children}</ul> : null}
    </li>
  )
}

/** The Danger zone's one non-link row: the delete control for an owner / staff viewer, or a calm
 *  header-only note otherwise (mirrors the legacy cockpit + the circle console Danger surface). */
function DangerRow({
  module,
  canDelete,
  spaceId,
}: {
  module: SpaceModule
  canDelete: boolean
  spaceId: string
}) {
  return (
    <li className="rounded-control border border-danger/30 bg-surface px-2.5 py-2 lift-1">
      <div className="flex items-center gap-2.5">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-danger-bg text-danger">
          <Trash2 className="h-3.5 w-3.5" aria-hidden />
        </span>
        <span className="min-w-0 flex-1 truncate text-body-sm font-medium text-text">{module.label}</span>
      </div>
      {canDelete && (
        <div className="mt-2">
          <DangerDelete
            entity="space"
            warning="Permanently deletes this space and everything it owns: all its events (with their RSVPs and check-ins), members, circles, pages, and CRM. This cannot be undone. End the Space's plan and any paid memberships first, and cancel events with paid tickets. Deleting does not stop payments or refund anyone, so it is refused while people are still paying."
            onDelete={deleteSpace.bind(null, spaceId)}
            redirectTo="/spaces"
            confirmText="DELETE"
          />
        </div>
      )}
    </li>
  )
}

/** The category nav for the hub: the browse sections as tabs (the Classifieds category-menu pattern),
 *  `?section=` in the URL so it is server-rendered + shareable. Profile & Settings trails them as a real
 *  tab (ADR-788), and since ADR-1336 it is the only door to a Space's settings. */
function HubNav({
  slug,
  section,
  sectionHref,
}: {
  slug: string
  section: SpaceHubSection
  /** How a tab links to another section. Default = the standalone `/manage?section=` page; the in-place
   *  Manage panel passes an override so the tabs soft-nav under the profile header instead (no reload). */
  sectionHref?: (key: SpaceHubSection) => string
}) {
  const href = sectionHref ?? ((key: SpaceHubSection) => `/spaces/${slug}/manage?section=${key}`)
  // Pill nav (the shared commerce/classifieds facet style, MarketplaceFacets): a rounded, filled-when-active
  // row instead of the underline strip, so the Manage areas read as one hub the same way Classifieds does.
  return (
    <nav className="flex flex-wrap gap-2" aria-label="Manage areas">
      {SPACE_HUB_SECTIONS.map((s) => {
        const on = s.key === section
        return (
          <Link
            key={s.key}
            href={href(s.key)}
            scroll={false}
            aria-current={on ? 'page' : undefined}
            className={
              'inline-flex tap-target items-center justify-center rounded-pill px-3 py-1.5 text-body-sm font-medium transition-colors ' +
              (on
                ? 'bg-primary text-on-primary'
                : 'border border-border text-muted hover:bg-surface-elevated hover:text-text')
            }
          >
            {s.label}
          </Link>
        )
      })}
    </nav>
  )
}

/** The flat <ul> of cards. Lifted out of FeatureGrid verbatim so a grouped tab and an ungrouped one
 *  render the SAME row markup, rather than two grids that can drift apart. */
function CardList({
  modules,
  slug,
  emphasis,
}: {
  modules: SpaceModule[]
  slug: string
  emphasis: readonly SpaceFunctionKey[]
}) {
  return (
    <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
      {modules.map((module) => {
        const href = panelHrefForModule(module, slug)
        if (!href) return null
        return <SectionRow key={module.id} module={module} href={href} suggested={isSuggestedByMode(module, emphasis)} />
      })}
    </ul>
  )
}

/** A grid of feature cards for one category — every feature is a top-level card WITHIN the category
 *  space (no nested sub-menus, owner directive). Ordered by Mode emphasis, then catalog order.
 *
 *  GROUP HEADERS (LIVE-294) when the tab declares any in SPACE_HUB_GROUPS. The directive still holds:
 *  every feature stays a TOP-LEVEL card in a flat list, `nested` is never passed, and no card becomes a
 *  child of another. A heading above a run of cards is not a sub-menu.
 *
 *  Three properties worth keeping if this is edited. (1) orderWithinGroupByEmphasis runs ONCE, before
 *  the split, so Mode emphasis orders WITHIN a group and can never reorder across them. (2) A group with
 *  no visible modules renders nothing, so a space with donations turned off never sees an empty heading.
 *  (3) Anything in no group lands in the TAIL, so adding a catalog row can never make a card vanish —
 *  the failure mode a hardcoded group list would otherwise have. */
function FeatureGrid({
  modules,
  slug,
  emphasis,
  section,
}: {
  modules: SpaceModule[]
  slug: string
  emphasis: readonly SpaceFunctionKey[]
  /** Omitted renders one ungrouped grid, which is what Resonance wants: it carries its own header
   *  above this already, so a second heading would stutter. */
  section?: SpaceHubSection
}) {
  const ordered = orderWithinGroupByEmphasis(modules, emphasis)
  const groups = section ? SPACE_HUB_GROUPS.filter((g) => g.section === section) : []
  if (groups.length === 0) return <CardList modules={ordered} slug={slug} emphasis={emphasis} />

  const tail = ordered.filter((m) => groupForCard(m, section!) === null)
  return (
    <div className="space-y-6">
      {groups.map((g) => {
        const inGroup = ordered.filter((m) => groupForCard(m, section!) === g.key)
        if (inGroup.length === 0) return null
        return (
          <div key={g.key}>
            <SectionHeader title={g.label} />
            <CardList modules={inGroup} slug={slug} emphasis={emphasis} />
          </div>
        )
      })}
      {tail.length > 0 && <CardList modules={tail} slug={slug} emphasis={emphasis} />}
    </div>
  )
}

/** Catalog rows the Space menu opens as rows of their own (space-console.tsx), so no Contacts card repeats them. */
const ROW_OF_ITS_OWN = new Set(['space.conversations'])

/** The hub tabs that render a grid of module cards, and so carry the open-access notice beneath it. */
const CARD_SECTIONS: ReadonlySet<SpaceHubSection> = new Set<SpaceHubSection>([
  'resonance',
  'offerings',
  'programs',
  'settings',
])

export function SpaceManageConsole({
  slug,
  modules,
  emphasis,
  section,
  dashboardEmbed,
  crmEmbed,
  marketingEmbed,
  canDelete,
  spaceId,
  sectionHref,
  identityEditor,
  websiteFeature,
  graceEndsLabel = null,
}: {
  slug: string
  /** The gated module manifest, in catalog order. */
  modules: SpaceModule[]
  /** The Mode's emphasized functions — a SECONDARY signal (tag + within-category order), never a gate. */
  emphasis: readonly SpaceFunctionKey[]
  /** The active hub tab (from `?section=`). */
  section: SpaceHubSection
  /** How the tabs link between sections. Omitted = the standalone `/manage?section=` page; the in-place
   *  Manage panel passes an override so the tabs soft-nav under the profile header (no reload). */
  sectionHref?: (key: SpaceHubSection) => string
  /** The command-center Home surface (revenue + members + needs-attention + activity + upcoming), built
   *  server-side and shown on the default `dashboard` tab (ADR-796). */
  dashboardEmbed?: React.ReactNode
  /** The embedded CRM roster node, built server-side by the page and shown atop the Resonance tab so the
   *  hub opens on the space's live Resonance CRM (owner directive). */
  crmEmbed?: React.ReactNode
  /** The embedded Marketing surface (email dashboard + pill sub-nav), built server-side and shown on the
   *  Marketing tab so it mirrors the admin CRM Marketing page exactly (owner directive). */
  marketingEmbed?: React.ReactNode
  /** Whether the Profile & Settings tab's Danger zone renders its delete control (owner / staff). */
  canDelete: boolean
  spaceId: string
  /** The Space identity editor, built server-side by the board and shown on the Profile & Settings tab
   *  beneath its cards (ADR-1336): the one door to a Space's identity, story, location, FAQ and
   *  visibility. */
  identityEditor?: React.ReactNode
  /** The Website feature card (SpaceWebsiteFeature, built server-side by the board), first on Profile & Settings. */
  websiteFeature?: React.ReactNode
  /** The beta grace window's end, already formatted ("October 1"), or null when the window is shut or
   *  unreadable. Resolved server-side in manage-board.tsx from the operator's own `beta_grace` setting:
   *  the SAME value featureGatesLive() reads, so the notice and the caps can never disagree. Null means
   *  the gates are biting (or may be), and the board says nothing rather than promising open access. */
  graceEndsLabel?: string | null
}) {
  // THE FREQUENCY CONSOLE (SITE_DESIGN, build-time): the standalone page sits in the design's admin shell,
  // whose sidebar IS these tabs and whose page frame carries the blurb (manage/page.tsx). So the pill tabs
  // and the blurb step aside there. The in-place Manage panel (a sectionHref override, under a Space's
  // profile header, outside the shell) keeps both, as DAWN does everywhere.
  const inShell = !sectionHref
  const blurb = inShell ? undefined : SPACE_HUB_SECTIONS.find((s) => s.key === section)?.blurb
  // The Profile & Settings tab renders the settings surface (identity · Team · Reviews · Plan & Billing ·
  // Danger); every other tab renders its flat feature cards, with the Resonance CRM roster atop Resonance.
  const inSection = modules.filter((m) => sectionForModule(m) === section)
  // The inbox has a menu row of its own (Messages, owner 2026-12-29), so the Contacts tab does not list it again as
  // a card. Automation stays: its rules page has no other door yet.
  const contactTools = inSection.filter((m) => !ROW_OF_ITS_OWN.has(m.id))

  return (
    <div>
      {!inShell && <HubNav slug={slug} section={section} sectionHref={sectionHref} />}
      <div className={inShell ? undefined : 'mt-5'}>
        {/* Resonance + Marketing render their own full surfaces (with their own headers / sub-nav); no hub
            blurb there. Every other tab keeps its short blurb above the feature cards. */}
        {blurb && section !== 'dashboard' && section !== 'resonance' && section !== 'marketing' && (
          <p className="mb-4 max-w-2xl text-body-sm text-muted">{blurb}</p>
        )}
        {section === 'dashboard' ? (
          dashboardEmbed
        ) : section === 'resonance' ? (
          // Community leads with the member viewer (health + master-detail roster), then surfaces the
          // rest of the CRM as cards: the board (People · Pipeline · Cockpit · Import, opened in the
          // `?panel=crm` workspace), the Inbox, Lead capture, Capture links, and Shared with team. Without
          // these, Pipeline + Cockpit had NO home inside Community (only `/crm` or a deep URL); the cards
          // give every CRM sub-function a visible entry point here.
          <div className="space-y-8">
            {crmEmbed}
            {contactTools.length > 0 && (
              <div>
                <SectionHeader title="CRM tools" />
                <FeatureGrid modules={contactTools} slug={slug} emphasis={emphasis} />
              </div>
            )}
          </div>
        ) : section === 'marketing' ? (
          marketingEmbed
        ) : section === 'settings' ? (
          <SpaceSettingsSurface
            slug={slug}
            modules={modules}
            canDelete={canDelete}
            spaceId={spaceId}
            identityEditor={identityEditor}
            websiteFeature={websiteFeature}
          />
        ) : inSection.length > 0 ? (
          <FeatureGrid modules={inSection} slug={slug} emphasis={emphasis} section={section} />
        ) : (
          <p className="text-body-sm text-subtle">Nothing here yet for this space.</p>
        )}
        {/* The open-access notice sits under whichever tab LISTS TOOLS (it replaced the badge legend that
            used to live here), so an owner meets it in the same glance as the cards it explains. Home is a
            metrics command center and Marketing embeds its own surface with its own sub-nav; neither is a
            catalog of tools, so neither carries it. The `graceEndsLabel` guard is the second half: with
            the window shut there is no open access to announce, so the board shows the cards alone. */}
        {CARD_SECTIONS.has(section) && graceEndsLabel && (
          <div className="mt-6">
            <BetaAccessNotice endsLabel={graceEndsLabel} />
          </div>
        )}
      </div>
    </div>
  )
}

/** The PROFILE & SETTINGS surface: Team, Reviews, Plan & usage, the space's identity editor, and the
  *  Danger zone: everything that is configuration rather than daily operation. This tab is the ONE door
 *  to a Space's settings (ADR-1336, LIVE-238): ADR-785 put it in the hub header, ADR-788 made it a tab,
 *  and the standalone /manage/settings frame and the /settings/basics editor both retired into it.
 *  The cards keep their one-tap reach (ADR-788's reason for the tab); the identity editor sits beneath
 *  them, and Danger stays last. */
export function SpaceSettingsSurface({
  slug,
  modules,
  canDelete,
  spaceId,
  identityEditor,
  websiteFeature,
}: {
  slug: string
  modules: SpaceModule[]
  canDelete: boolean
  spaceId: string
  /** The identity editor (SpaceIdentityEditor, built server-side by the board): the same forms the rail
   *  stacks inline for `space.basics`, plus the completeness meter, location and FAQ editors. */
  identityEditor?: React.ReactNode
  /** The Website feature: leads the tab, above the configuration cards. */
  websiteFeature?: React.ReactNode
}) {
  const settingsModules = modules.filter((m) => sectionForModule(m) === 'settings')
  // `space.basics` IS this surface now (the identity editor below), so it draws no card here: a card
  // linking to the tab you are standing on is a circular row (space-hub.ts). It keeps its catalog row
  // for the rail's inline body, the hub search, and the FAQ block's CTA.
  const cards = settingsModules.filter((m) => m.id !== 'space.danger' && m.id !== 'space.basics')
  const danger = settingsModules.find((m) => m.id === 'space.danger')
  return (
    <div className="space-y-6">
      {websiteFeature}
      {/* MENU & FEATURES (ADR-796): the discoverable entry to the Module Manager, where the owner turns on
          the advanced tools (Airwaves, Loom, Automation, and the rest) that
          progressive disclosure keeps folded by default, and tidies their menu. Without this card the
          Module Manager was only reachable by typing /manage/modules by hand from the in-place console. */}
      <Link
        href={`/spaces/${slug}/manage/modules`}
        className="group flex items-center gap-3 rounded-control border border-border bg-surface px-3.5 py-3 lift-1 outline-none transition-colors hover:border-border-strong hover:bg-surface-elevated focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas motion-reduce:transition-none"
      >
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-primary-bg text-primary-strong">
          <SlidersHorizontal className="h-4 w-4" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-body-sm font-semibold text-text">Page Tools</span>
          <span className="mt-0.5 block text-meta text-muted">Turn on more tools or tidy which ones show in your menu.</span>
        </span>
        <ArrowRight
          className="h-4 w-4 shrink-0 text-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-primary-strong motion-reduce:transition-none"
          aria-hidden
        />
      </Link>
      {/* MODE & FOCUS (audit fix): a full, working surface (switch Mode/Focus, preview what it turns on,
          override facets) that had NO entry point from the console/hub/search — reachable only from a few
          offering empty-state prompts. This card is its discoverable home, so an owner can find where to
          change what their space emphasizes. */}
      <Link
        href={`/spaces/${slug}/manage/mode`}
        className="group flex items-center gap-3 rounded-control border border-border bg-surface px-3.5 py-3 lift-1 outline-none transition-colors hover:border-border-strong hover:bg-surface-elevated focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas motion-reduce:transition-none"
      >
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-primary-bg text-primary-strong">
          <Compass className="h-4 w-4" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-body-sm font-semibold text-text">Mode and focus</span>
          <span className="mt-0.5 block text-meta text-muted">Choose your Space’s mode, focus, and which tools it highlights.</span>
        </span>
        <ArrowRight
          className="h-4 w-4 shrink-0 text-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-primary-strong motion-reduce:transition-none"
          aria-hidden
        />
      </Link>
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {cards.map((module) => {
          const href = panelHrefForModule(module, slug)
          if (!href) return null
          return <SectionRow key={module.id} module={module} href={href} suggested={false} />
        })}
      </ul>
      {identityEditor}
      {danger && (
        <section>
          <SectionHeader title="Danger zone" />
          <ul className="-mt-1">
            <DangerRow module={danger} canDelete={canDelete} spaceId={spaceId} />
          </ul>
        </section>
      )}
    </div>
  )
}
