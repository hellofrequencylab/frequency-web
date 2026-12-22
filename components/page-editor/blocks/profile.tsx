import { formatDateWeekday } from '@/lib/format-date'
import Link from 'next/link'
import { InlineText } from '@/components/sites/inline-text'
import {
  Building2,
  MapPin,
  Clock,
  Phone,
  Mail,
  Link2,
  Calendar,
  CalendarCheck,
  ArrowUpRight,
  ArrowRight,
  Users,
  Sparkles,
  CalendarDays,
  Package,
  Route,
  Globe,
  Video,
  Star,
  Music,
} from 'lucide-react'
import type { ComponentConfig } from '@/lib/page-editor/types'

import { getInitials } from '@/lib/utils'
import { avatarSrc, avatarFocusStyle } from '@/lib/images/avatar-focus'
import { normalizeHttpUrl } from '@/lib/safe-url'
import { focalClass } from '@/lib/page-editor/image-controls'
import { CtaButton } from '@/components/page-editor/blocks/kit'
import { OfferingsMenu } from '@/components/page-editor/blocks/offerings-menu'
import { ContactFormBlock } from '@/components/spaces/contact-form-block'
import { loomImageField, loomSquareImageField } from '@/lib/page-editor/loom-image-field'
import { memberPickerField } from '@/lib/page-editor/member-picker-field'
// TYPE-ONLY import: erased at build, so this NEVER drags the server reader (createAdminClient) into
// the client editor bundle. The Profile blocks read the shared identity + live counts off
// `puck.metadata.space`, injected by the RSC render paths (components/spaces/space-landing.tsx +
// the Spotlight render bridge). This is the build-trap boundary: a Profile block imports NOTHING
// server-only.
import type {
  SpaceIdentity,
  SpaceHighlight,
  SpaceStat,
  SpaceEventItem,
  SpaceBookingInfo,
  SpacePracticesData,
  SpacePracticeItem,
  SpaceCircleItem,
  SpaceTeamMember,
} from '@/lib/spaces/content-data'
// PURE + client-safe (no server imports): the central profile data type + the central-wins merge.
import {
  mergeField,
  formatServicePrice,
  formatServiceDuration,
  formatServiceDeposit,
  formatServicePackage,
  isServiceListed,
  offeringsLayout,
  type SpaceOffering,
  type SpaceProfileData,
  type SpaceSocialLink,
} from '@/lib/spaces/profile-data'

// ─────────────────────────────────────────────────────────────────────────────
// PROFILE BLOCKS (Puck content blocks, Phase 4). A profile-native block set styled
// like a Facebook business page but painted entirely from the app's DAWN design
// system (clean cards, semantic tokens, one consistent radius/spacing/type scale) --
// NOT the marketing display-type blocks. Each block is dual-purpose (editable in
// <Puck>, rendered by <Render>), operator-movable/removable, and reads the shared
// Space identity + live counts off `puck.metadata.space` where dynamic:
//   SpaceIdentityHeader - THE shared cover + logo + name + tagline + primary CTA
//                         header (renders the SAME on the space AND the Spotlight).
//   SpaceAbout          - a clean about / story card.
//   SpaceHighlights     - a calm, card-like stat strip (members / offerings / ...).
//   SpaceOfferings      - the services the space provides, as a card grid.
//   SpaceContact        - contact + hours as an info card.
//   SpaceTeam           - the people, as avatar cards.
//   SpaceCTA            - a tasteful conversion band (card + one button).
// A block with nothing to show renders a placeholder on the EDITOR CANVAS (`puck.isEditing`)
// and nothing at all on the live page, so a block never depends on live data, an operator can
// still see + move an unfilled section, and a visitor never meets operator scaffolding. This
// module stays client-safe. Copy is CONTENT-VOICE: plain, no em dashes, never invented counts.
//
// UNIFORM + WHITE-LABEL (AGENTS.md D4/D6): every card uses the SAME semantic tokens +
// the SAME radius/spacing scale, so any space looks cohesive + best-practice out of the
// box, then themes to the space's brand accent at the render layer. No hardcoded hex,
// no text-[10/11px].
// ─────────────────────────────────────────────────────────────────────────────

type PuckArg = { metadata?: Record<string, unknown>; isEditing?: boolean } | undefined
function identityFrom(puck: PuckArg): SpaceIdentity | undefined {
  const space = puck?.metadata?.space as { identity?: SpaceIdentity } | undefined
  return space?.identity
}
function highlightsFrom(puck: PuckArg): SpaceHighlight[] {
  const space = puck?.metadata?.space as { highlights?: SpaceHighlight[] } | undefined
  return space?.highlights ?? []
}
function statsFrom(puck: PuckArg): SpaceStat[] {
  const space = puck?.metadata?.space as { stats?: SpaceStat[] } | undefined
  return space?.stats ?? []
}
function eventsFrom(puck: PuckArg): SpaceEventItem[] {
  const space = puck?.metadata?.space as { events?: SpaceEventItem[] } | undefined
  return space?.events ?? []
}
function bookingFrom(puck: PuckArg): SpaceBookingInfo | undefined {
  const space = puck?.metadata?.space as { booking?: SpaceBookingInfo } | undefined
  return space?.booking
}
/** The SpacePractices `only` filter: keep a journey whose title contains the word or whose category
 *  equals it (both case-insensitive). Blank keeps everything. */
export function filterJourneysByOnly(journeys: SpacePracticeItem[], only: unknown): SpacePracticeItem[] {
  const word = String(only ?? '').trim().toLowerCase()
  if (!word) return journeys
  return journeys.filter((j) => j.title.toLowerCase().includes(word) || (j.category ?? '').trim().toLowerCase() === word)
}

function practicesFrom(puck: PuckArg): SpacePracticesData | undefined {
  const space = puck?.metadata?.space as { practices?: SpacePracticesData } | undefined
  return space?.practices
}
function communityFrom(puck: PuckArg): SpaceCircleItem[] | undefined {
  const space = puck?.metadata?.space as { community?: SpaceCircleItem[] } | undefined
  return space?.community
}
// Where "All circles" on that block goes: the Space's public Circles tab (ADR-1094). Null in the
// editor canvas and on a member Spotlight (no slug to build from), where the block renders no link
// rather than a broken one.
function communityHrefFrom(puck: PuckArg): string | null {
  const space = puck?.metadata?.space as { communityHref?: string | null } | undefined
  return space?.communityHref ?? null
}
// The Team block's picked network members, resolved to live cards keyed by profile id. Injected by the
// render path (space-landing.tsx); undefined in the editor canvas, where the block shows only its stub.
function teamPicksFrom(puck: PuckArg): Record<string, SpaceTeamMember> | undefined {
  const space = puck?.metadata?.space as { teamPicks?: Record<string, SpaceTeamMember> } | undefined
  return space?.teamPicks
}
// The CENTRAL business info + story (single source of truth). Blocks read this off metadata and merge
// it OVER their own inline props (mergeField: central wins), so editing the Business Info form once
// updates every block + surface. Undefined in the editor / a member Spotlight (blocks use their props).
function profileFrom(puck: PuckArg): SpaceProfileData | undefined {
  const space = puck?.metadata?.space as { profile?: SpaceProfileData } | undefined
  return space?.profile
}

// Shown ONLY in the editor canvas so an unfilled authored section stays visible + draggable there.
// The LIVE page never shows a stub: an empty section renders nothing (every stub below is behind
// `puck.isEditing`), so a visitor never meets a dashed "add your content" box.
//
// `puck.isEditing` is the ONLY correct gate here. It used to be hardcoded false in the render path
// (ADR-927), and several blocks compensated by treating "no live metadata" as "must be the editor".
// That heuristic was wrong in BOTH directions: the Space page editor injects the real metadata
// (WYSIWYG), so the operator saw no placeholder; and a live Space with no rows yet has empty
// metadata, so the VISITOR saw the placeholder. BlockRender now carries the real editing state, so
// the rule is simply: nothing to show + editing ⇒ stub; nothing to show + live ⇒ render nothing.
function EditorStub({ label, hint }: { label: string; hint: string }) {
  return (
    <div className="rounded-card border border-dashed border-border bg-surface/60 px-4 py-12 text-center text-body-sm text-muted">
      {label}
      <span className="mt-1 block text-2xs text-muted">{hint}</span>
    </div>
  )
}

// The ANCHOR seam for the pre-populated profile menu: each section-level block renders inside a
// <section id> so the chrome's derived menu (lib/spaces/section-anchors.ts) can deep-link to it.
// `scroll-mt` clears BOTH the global header AND the sticky profile sub-nav pinned beneath it on jump,
// so an anchored section lands just below the persistent menu (which stays in view) rather than hidden
// under it; `empty:hidden` collapses the wrapper when the block renders nothing (honest-empty), so a
// hidden section never leaves a phantom gap in the stack.
function AnchorSection({ anchor, children, root }: { anchor: string; children: React.ReactNode; root?: boolean }) {
  return (
    <section id={anchor} className="scroll-mt-36 empty:hidden" data-el-root={root || undefined}>
      {children}
    </section>
  )
}

// One consistent card shell every Profile info card composes, so the set reads as ONE kit (matched
// radius, surface, padding). SOLID: a real surface with a full border and a soft shadow, so each
// section reads as a deliberate, well-defined card that stands off the canvas (the old hairline
// translucent treatment washed out and read as cramped). `ink` swaps to the dark-band treatment for
// legibility. One radius/spacing/elevation rhythm across the whole set. `rounded-card` (not a
// rounded-2xl literal): the Space's page theme shapes its cards (ADR-578 — editorial squares them,
// playful pillows them); the [data-space-theme] baseline pin keeps `bold` at exactly today's 1rem.
//
// `data-fq` (here and on the offering card and stat tiles below) names the part for the Frequency Space
// page scope (app/themes/frequency/space-page.css), which dresses it in the kit's idiom there and nowhere
// else: the attribute is inert on a Space website and under DAWN. Light bands only; an `ink` card keeps
// its dark treatment in every design.
function InfoCard({ children, ink, className = '', root = true }: { children: React.ReactNode; ink?: boolean; className?: string; root?: boolean }) {
  return (
    <div
      data-fq={ink ? undefined : 'panel'}
      data-el-root={root || undefined}
      className={`rounded-card border ${ink ? 'border-on-ink/10 bg-on-ink/5' : 'border-border bg-surface shadow-sm'} p-6 sm:p-8 ${className}`}
    >
      {children}
    </div>
  )
}

// A quiet card-title lockup (eyebrow + heading), calmer than the marketing DisplayHeading -- this set
// is a profile, not a landing page, so headings are plain bold, never full-bleed display type.
// `font-section` / `font-eyebrow`: the page theme's per-role treatment hooks (ADR-578) -- both resolve
// to exactly these computed styles for a `bold` (default) Space, so only the five styled themes shift.
function CardTitle({ eyebrow, heading, ink }: { eyebrow?: string; heading?: string; ink?: boolean }) {
  if (!eyebrow && !heading) return null
  return (
    <div className="mb-6" data-el-group>
      {eyebrow && (
        <p data-el="eyebrow" className={`font-eyebrow text-2xs font-bold uppercase tracking-eyebrow ${ink ? 'text-primary' : 'text-primary-strong'}`}>
          {eyebrow}
        </p>
      )}
      {heading && (
        <h2 data-el="heading" className={`font-section mt-1.5 text-lead font-bold tracking-tight sm:text-page-title ${ink ? 'text-on-ink' : 'text-text'}`}>
          {heading}
        </h2>
      )}
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. SpaceIdentityHeader -- THE shared cover + logo + name identity. FB-business-page
// layout: a cover band with the logo/name lockup overlapping it. Renders the SAME on
// the space landing AND a brand/space Spotlight (uniform by default). The operator can
// toggle it off or override the cover/logo per surface.
// ─────────────────────────────────────────────────────────────────────────────

// Cover heights per MODE. `header` is a compact identity band (shorter than the old default);
// `hero` is a tall, immersive cover with a taller floor. `height` re-selects within each mode.
const HEADER_COVER_HEIGHT: Record<string, string> = {
  short: 'h-28 sm:h-36',
  medium: 'h-36 sm:h-44',
  tall: 'h-48 sm:h-56',
}
const HERO_COVER_HEIGHT: Record<string, string> = {
  short: 'h-72 sm:h-96',
  medium: 'h-80 sm:h-[30rem]',
  tall: 'h-96 sm:h-[34rem]',
}

// The logo + name + type + tagline lockup, shared by both modes. `overlay` paints it for
// legibility on top of a hero cover image (on-ink tokens); otherwise it reads on the card surface.
function IdentityLockup({
  identity,
  logo,
  showFollow,
  overlay,
}: {
  identity: SpaceIdentity
  logo: string
  showFollow: boolean
  overlay?: boolean
}) {
  return (
    <div data-el-root className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="flex min-w-0 items-end gap-4" data-el-group>
        <div data-el="logoOverride" className={`shrink-0 ${overlay ? '' : '-mt-10 sm:-mt-12'}`}>
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element -- operator-supplied logo URL
            <img
              src={logo}
              alt=""
              className="h-20 w-20 rounded-card border-4 border-surface bg-surface object-contain shadow-md sm:h-24 sm:w-24"
            />
          ) : (
            <span className="flex h-20 w-20 items-center justify-center rounded-card border-4 border-surface bg-surface-elevated text-page-title font-bold text-subtle shadow-md sm:h-24 sm:w-24">
              {getInitials(identity.name)}
            </span>
          )}
        </div>
        <div className="min-w-0 pb-1" data-el-group>
          <div className="flex flex-wrap items-center gap-2" data-el-group>
            <h1
              data-el="name"
              className={`min-w-0 break-words font-bold leading-tight ${
                overlay ? 'text-display-h3 text-on-ink' : 'text-page-title text-text'
              }`}
            >
              {identity.name}
            </h1>
            {identity.typeLabel && (
              <span
                data-el="typeLabel"
                className={`inline-flex items-center gap-1.5 rounded-pill px-2.5 py-0.5 text-2xs font-semibold ${
                  overlay ? 'bg-on-ink/15 text-on-ink' : 'bg-primary-bg text-primary-strong'
                }`}
              >
                <Building2 className="h-3 w-3" aria-hidden />
                {identity.typeLabel}
              </span>
            )}
          </div>
          {identity.tagline && (
            <p data-el="tagline" className={`mt-1 max-w-2xl text-body-sm ${overlay ? 'text-on-ink-muted' : 'text-muted'}`}>
              {identity.tagline}
            </p>
          )}
        </div>
      </div>
      {(identity.primaryCta || showFollow) && (
        <div data-el="showFollow" className="flex shrink-0 flex-wrap items-center gap-2 pb-1">
          {identity.primaryCta && (
            <Link
              href={identity.primaryCta.href || '#'}
              className="inline-flex items-center gap-2 rounded-control bg-primary px-6 py-2.5 text-body-sm font-bold text-on-primary transition-colors hover:bg-primary-hover shadow-pop"
            >
              {identity.primaryCta.label}
            </Link>
          )}
          {showFollow && (
            <span
              className={`inline-flex items-center gap-2 rounded-control border px-6 py-2.5 text-body-sm font-bold ${
                overlay ? 'border-on-ink/40 text-on-ink' : 'border-border-strong text-text'
              }`}
            >
              Follow
            </span>
          )}
        </div>
      )}
    </div>
  )
}

export function SpaceIdentityHeaderBlock({
  identity,
  coverOverride,
  logoOverride,
  focal,
  height,
  showFollow,
  style,
}: {
  identity: SpaceIdentity
  coverOverride?: string
  logoOverride?: string
  focal?: string
  height?: string
  showFollow?: boolean
  style?: string
}) {
  const cover = coverOverride || identity.coverUrl || ''
  const logo = logoOverride || identity.logoUrl || ''

  // ── HERO: full-width, taller, immersive. The cover breaks the card container (no max-w, no outer
  // border/radius) and reads edge-to-edge within the page content area, with the identity lockup
  // anchored to the bottom over a legibility scrim.
  if (style === 'hero') {
    const h = HERO_COVER_HEIGHT[height ?? 'medium'] ?? HERO_COVER_HEIGHT.medium
    return (
      <section className="w-full">
        <div
          className={`relative w-full overflow-hidden ${h} ${
            cover ? '' : 'bg-gradient-to-br from-primary-bg/40 via-surface-elevated to-surface'
          }`}
        >
          {cover && (
            // eslint-disable-next-line @next/next/no-img-element -- operator-supplied cover URL, not a build-time asset
            <img src={cover} alt="" data-el="coverOverride" className={`h-full w-full object-cover ${focalClass(focal)}`} />
          )}
          {/* Legibility scrim so the overlaid lockup stays readable on any cover. */}
          <div className="absolute inset-0 bg-gradient-to-t from-ink/70 via-ink/25 to-transparent" />
          <div className="absolute inset-x-0 bottom-0">
            <div className="mx-auto w-full max-w-5xl px-6 pb-8">
              <IdentityLockup identity={identity} logo={logo} showFollow={!!showFollow} overlay />
            </div>
          </div>
        </div>
      </section>
    )
  }

  // ── HEADER (default): the contained business-page identity card, now a compact band (shorter
  // default cover than before), with the logo chip overlapping the cover.
  const h = HEADER_COVER_HEIGHT[height ?? 'medium'] ?? HEADER_COVER_HEIGHT.medium
  return (
    <section className="w-full pt-4">
      <div className="overflow-hidden rounded-card border border-border bg-surface shadow-2xs">
        {/* Cover band. A neutral tinted fill when there is no uploaded cover, so the header still reads
            as an intentional identity card, never broken. */}
        <div className={`relative w-full ${h} ${cover ? '' : 'bg-gradient-to-br from-primary-bg/40 via-surface-elevated to-surface'}`}>
          {cover && (
            // eslint-disable-next-line @next/next/no-img-element -- operator-supplied cover URL, not a build-time asset
            <img src={cover} alt="" data-el="coverOverride" className={`h-full w-full object-cover ${focalClass(focal)}`} />
          )}
        </div>
        {/* Identity lockup: the logo chip overlaps the cover (FB business page), name + type badge +
            tagline beside it, the primary action + follow trailing. */}
        <div className="px-6 pb-6">
          <IdentityLockup identity={identity} logo={logo} showFollow={!!showFollow} />
        </div>
      </div>
    </section>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. SpaceAbout -- a clean about / story card.
// ─────────────────────────────────────────────────────────────────────────────

export function SpaceAboutBlock({
  eyebrow,
  heading,
  body,
  ink,
  editing,
}: {
  eyebrow?: string
  heading?: string
  body?: string
  ink?: boolean
  /** Editor canvas only: keep an unfilled section visible + draggable there. */
  editing?: boolean
}) {
  // Honest-empty: no story, no card on the LIVE page (a heading over nothing reads as broken to a
  // visitor); the stub keeps the section placeable in the editor.
  // `!body?.trim()`, not `!body`: a whitespace-only story is truthy, so it cleared the old guard
  // and then `split('\n').filter(Boolean)` returned [] — an InfoCard with a heading over an empty
  // div, which is exactly the "heading over nothing reads as broken" case this guard exists to
  // prevent. The guard was one character short of doing what its own comment promised.
  if (!body?.trim()) {
    if (!editing) return null
    return (
      <div>
        <CardTitle eyebrow={eyebrow} heading={heading} ink={ink} />
        <EditorStub label="About" hint="Tell people who you are and what to expect" />
      </div>
    )
  }
  // No `{body && …}` here: both arms of the guard above return, so every path that reaches this
  // point has a non-empty body and TypeScript has already narrowed it to `string`. The wrapper
  // could never be false — CodeQL flagged it, and it was right.
  return (
    <InfoCard ink={ink}>
      <CardTitle eyebrow={eyebrow} heading={heading} ink={ink} />
      <div data-el="body" className={`space-y-3 text-body leading-relaxed ${ink ? 'text-on-ink-muted' : 'text-muted'}`}>
        {body.split('\n').filter(Boolean).map((p, i) => (
          <p key={i}>{p}</p>
        ))}
      </div>
    </InfoCard>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. SpaceHighlights -- a calm, card-like stat strip (members / offerings / ...),
// NOT the marketing StatRow. Reads live counts off metadata; nothing when empty.
// ─────────────────────────────────────────────────────────────────────────────

export function SpaceHighlightsBlock({ highlights, ink }: { highlights: SpaceHighlight[]; ink?: boolean }) {
  if (highlights.length === 0) return null
  const shown = highlights.slice(0, 4)
  // Social proof reads STRONGER when the strip fills its row: fan to the item count from `sm` up
  // instead of staying locked at two columns on wide viewports (mobile-first single-column pair).
  const cols = shown.length >= 4 ? 'sm:grid-cols-4' : shown.length === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
  return (
    <div data-el-root className={`grid grid-cols-2 gap-4 ${cols}`}>
      {shown.map((s, i) => (
        <div
          key={s.label}
          data-el={`highlights.${i}`}
          className={`rounded-card border p-6 text-center ${ink ? 'border-on-ink/10 bg-on-ink/5' : 'border-border bg-surface shadow-sm'}`}
        >
          <div data-fq={ink ? undefined : 'num'} className={`text-3xl font-bold tracking-tight ${ink ? 'text-on-ink' : 'text-text'}`}>
            {s.value.toLocaleString()}
          </div>
          <div data-fq={ink ? undefined : 'num-label'} className={`mt-1.5 text-2xs font-semibold uppercase tracking-wide ${ink ? 'text-on-ink-muted' : 'text-muted'}`}>
            {s.label}
          </div>
        </div>
      ))}
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// 3b. SpaceStats -- the operator-CONFIGURABLE live stat band. Richer than the calm
// SpaceHighlights strip: the operator chooses WHICH metrics to show (from the resolved
// set) and can override each label. Still HONEST -- a metric that resolves to zero (or is
// absent from the resolved set) is dropped, never invented. Reads the full resolved stat
// set off metadata; renders nothing when nothing selected resolves to a positive count.
// ─────────────────────────────────────────────────────────────────────────────

/** One operator-chosen metric row: which metric + an optional label override. */
type StatChoice = { metric?: string; label?: string }

// The metrics the operator can surface, matching the resolver's metric keys. Icons + a plain default
// label; the block still hides any that resolve to zero (honest at day zero).
const STAT_METRIC_META: Record<string, { label: string; icon: React.ReactNode }> = {
  members: { label: 'Members', icon: <Users className="h-4 w-4" aria-hidden /> },
  clients: { label: 'Clients', icon: <Users className="h-4 w-4" aria-hidden /> },
  offerings: { label: 'Offerings', icon: <Package className="h-4 w-4" aria-hidden /> },
  sessions: { label: 'Upcoming sessions', icon: <CalendarDays className="h-4 w-4" aria-hidden /> },
  practices: { label: 'Practices', icon: <Sparkles className="h-4 w-4" aria-hidden /> },
  circles: { label: 'Circles', icon: <Users className="h-4 w-4" aria-hidden /> },
}

/** One resolved stat tile the SpaceStats block renders. PURE selection output (no JSX). */
export type SelectedStat = { metric: string; label: string; value: number }

/**
 * The operator's chosen metrics, resolved to their live values, in the operator's order. HONEST:
 * a metric that is not in the resolved set, or resolves to zero (or less), is DROPPED, so a
 * brand-new Space never shows an invented number. A blank label override falls back to the resolved
 * label, then the metric's default label, then the metric key. Pure + unit-testable.
 */
export function selectSpaceStats(choices: StatChoice[], stats: SpaceStat[]): SelectedStat[] {
  const byMetric = new Map(stats.map((s) => [s.metric, s]))
  const out: SelectedStat[] = []
  for (const c of choices) {
    const metric = c.metric
    if (!metric) continue
    const resolved = byMetric.get(metric as SpaceStat['metric'])
    if (!resolved || resolved.value <= 0) continue
    const label = c.label?.trim() || resolved.label || STAT_METRIC_META[metric]?.label || metric
    out.push({ metric, label, value: resolved.value })
  }
  return out
}

export function SpaceStatsBlock({
  eyebrow,
  heading,
  choices,
  stats,
  ink,
}: {
  eyebrow?: string
  heading?: string
  choices: StatChoice[]
  stats: SpaceStat[]
  ink?: boolean
}) {
  const shown = selectSpaceStats(choices, stats)
  if (shown.length === 0) return null
  const cols = shown.length >= 4 ? 'sm:grid-cols-4' : shown.length === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
  return (
    <div data-el-root>
      <CardTitle eyebrow={eyebrow} heading={heading} ink={ink} />
      <div data-el="metrics" className={`grid grid-cols-2 gap-4 ${cols}`}>
        {shown.map((s) => (
          <div
            key={s.metric}
            className={`rounded-card border p-6 ${ink ? 'border-on-ink/10 bg-on-ink/5' : 'border-border bg-surface shadow-sm'}`}
          >
            <span
              className={`inline-flex h-9 w-9 items-center justify-center rounded-control ${ink ? 'bg-on-ink/10 text-primary' : 'bg-primary-bg text-primary-strong'}`}
            >
              {STAT_METRIC_META[s.metric]?.icon}
            </span>
            <div data-fq={ink ? undefined : 'num'} className={`mt-3 text-3xl font-bold tracking-tight ${ink ? 'text-on-ink' : 'text-text'}`}>
              {s.value.toLocaleString()}
            </div>
            <div data-fq={ink ? undefined : 'num-label'} className={`mt-1 text-2xs font-semibold uppercase tracking-wide ${ink ? 'text-on-ink-muted' : 'text-muted'}`}>
              {s.label}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// 3c. SpaceQuickLinks -- an operator-authored list of labeled jump links (book, menu,
// socials, ...). Pure operator content; empty rows are dropped, and the block renders
// nothing on the live page when there are no valid links.
// ─────────────────────────────────────────────────────────────────────────────

type QuickLink = { label?: string; href?: string }

export function SpaceQuickLinksBlock({
  eyebrow,
  heading,
  links,
  ink,
  editing,
}: {
  eyebrow?: string
  heading?: string
  links: QuickLink[]
  ink?: boolean
  /** Editor canvas only: keep an unfilled section visible + draggable there. */
  editing?: boolean
}) {
  const shown = links.filter((l) => (l.label || '').trim() && (l.href || '').trim())
  if (shown.length === 0) {
    // Honest-empty on the LIVE page; the stub keeps the section placeable in the editor.
    if (!editing) return null
    return (
      <div>
        <CardTitle eyebrow={eyebrow} heading={heading} ink={ink} />
        <EditorStub label="Quick links" hint="Add labeled links to booking, menus, or socials" />
      </div>
    )
  }
  const external = (href: string) => /^https?:\/\//i.test(href)
  return (
    <InfoCard ink={ink}>
      <CardTitle eyebrow={eyebrow} heading={heading} ink={ink} />
      <ul data-el="links" className="grid gap-2 sm:grid-cols-2">
        {shown.map((l, i) => {
          const href = (l.href as string).trim()
          const isExt = external(href)
          return (
            <li key={i}>
              <a
                href={href}
                {...(isExt ? { target: '_blank', rel: 'noreferrer' } : {})}
                className={`group flex items-center justify-between gap-2 rounded-xl border px-4 py-3 text-body-sm font-semibold transition-colors ${
                  ink
                    ? 'border-on-ink/10 bg-on-ink/5 text-on-ink hover:bg-on-ink/10'
                    : 'border-border/60 bg-surface/60 text-text hover:border-primary/40 hover:bg-primary-bg/20'
                }`}
              >
                <span className="min-w-0 truncate">{(l.label as string).trim()}</span>
                <ArrowUpRight
                  className={`h-4 w-4 shrink-0 ${ink ? 'text-primary' : 'text-primary-strong'}`}
                  aria-hidden
                />
              </a>
            </li>
          )
        })}
      </ul>
    </InfoCard>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// 3d. SpaceEvents -- the Space's UPCOMING events, live off metadata (listEventsForSpace).
// Operator sets a title + a max count; HONEST-empty when the Space has no upcoming events
// (renders nothing on the live page, a placeholder in the editor).
// ─────────────────────────────────────────────────────────────────────────────

export function SpaceEventsBlock({
  eyebrow,
  heading,
  events,
  max,
  ink,
}: {
  eyebrow?: string
  heading?: string
  events: SpaceEventItem[]
  max: number
  ink?: boolean
}) {
  const shown = events.slice(0, Math.max(1, max))
  if (shown.length === 0) return null
  return (
    <InfoCard ink={ink}>
      <CardTitle eyebrow={eyebrow} heading={heading} ink={ink} />
      <ul data-el="events" className="space-y-3">
        {shown.map((e) => {
          const d = new Date(e.startsAt)
          const month = d.toLocaleDateString('en-US', { month: 'short' }).toUpperCase()
          const day = d.getDate()
          const when = formatDateWeekday(d)
          return (
            <li key={e.id}>
              <Link
                href={`/events/${e.slug}`}
                className={`flex items-center gap-4 rounded-xl border px-4 py-3 transition-colors ${
                  ink
                    ? 'border-on-ink/10 bg-on-ink/5 hover:bg-on-ink/10'
                    : 'border-border/60 bg-surface/60 hover:border-primary/40 hover:bg-primary-bg/20'
                }`}
              >
                <span
                  className={`flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl ${
                    ink ? 'bg-on-ink/10' : 'bg-primary-bg'
                  }`}
                >
                  <span className={`text-3xs font-bold leading-none ${ink ? 'text-primary' : 'text-primary-strong'}`}>{month}</span>
                  <span className={`text-body font-bold leading-tight ${ink ? 'text-on-ink' : 'text-primary-strong'}`}>{day}</span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className={`block truncate text-body-sm font-bold ${ink ? 'text-on-ink' : 'text-text'}`}>{e.title}</span>
                  <span className={`block text-2xs ${ink ? 'text-on-ink-muted' : 'text-muted'}`}>{when}</span>
                </span>
                <Calendar className={`h-4 w-4 shrink-0 ${ink ? 'text-primary' : 'text-primary-strong'}`} aria-hidden />
              </Link>
            </li>
          )
        })}
      </ul>
    </InfoCard>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// 3f. SpacePractices -- the Space's LIVE practices + journeys (block parity with the
// profile Practices surfaces). Reads both lists off metadata (listPracticesForSpace +
// listJourneyPlansForSpace); renders "Practices to start" and "Journeys to begin" as
// linked card rows. HONEST-empty: a group with no rows is dropped, and the whole block
// renders nothing on the live page when the Space has neither.
// ─────────────────────────────────────────────────────────────────────────────

/** One linked practice/journey row: an emoji chip, the title + summary, and an optional adopted count. */
function PracticeRow({ item, hrefBase, fallbackEmoji, ink }: { item: SpacePracticeItem; hrefBase: string; fallbackEmoji: string; ink?: boolean }) {
  return (
    <li>
      <Link
        href={`/${hrefBase}/${item.slug}`}
        className={`flex items-start gap-4 rounded-xl border px-4 py-3 transition-colors ${
          ink
            ? 'border-on-ink/10 bg-on-ink/5 hover:bg-on-ink/10'
            : 'border-border/60 bg-surface/60 hover:border-primary/40 hover:bg-primary-bg/20'
        }`}
      >
        <span
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-body-lg ${ink ? 'bg-on-ink/10' : 'bg-primary-bg'}`}
          aria-hidden
        >
          {item.emoji || fallbackEmoji}
        </span>
        <span className="min-w-0 flex-1">
          <span className={`block truncate text-body-sm font-bold ${ink ? 'text-on-ink' : 'text-text'}`}>{item.title}</span>
          {item.summary && (
            <span className={`mt-0.5 block line-clamp-2 text-2xs ${ink ? 'text-on-ink-muted' : 'text-muted'}`}>{item.summary}</span>
          )}
          {item.adoptCount > 0 && (
            <span className={`mt-1 block text-3xs font-semibold uppercase tracking-wide ${ink ? 'text-on-ink-muted' : 'text-muted'}`}>
              {item.adoptCount.toLocaleString()} adopted
            </span>
          )}
        </span>
      </Link>
    </li>
  )
}

export function SpacePracticesBlock({
  eyebrow,
  heading,
  practicesHeading,
  journeysHeading,
  data,
  ink,
}: {
  eyebrow?: string
  heading?: string
  practicesHeading?: string
  journeysHeading?: string
  data: SpacePracticesData
  ink?: boolean
}) {
  const practices = data.practices ?? []
  const journeys = data.journeys ?? []
  if (practices.length === 0 && journeys.length === 0) return null
  return (
    <InfoCard ink={ink}>
      <CardTitle eyebrow={eyebrow} heading={heading} ink={ink} />
      <div className="space-y-6" data-el-group>
        {practices.length > 0 && (
          <div data-el="practicesHeading">
            {practicesHeading && (
              <h3 className={`mb-3 inline-flex items-center gap-2 text-body-sm font-bold ${ink ? 'text-on-ink' : 'text-text'}`}>
                <Sparkles className={`h-4 w-4 ${ink ? 'text-primary' : 'text-primary-strong'}`} aria-hidden />
                {practicesHeading}
              </h3>
            )}
            <ul className="space-y-3">
              {practices.map((p) => (
                <PracticeRow key={p.id} item={p} hrefBase="practices" fallbackEmoji="🌀" ink={ink} />
              ))}
            </ul>
          </div>
        )}
        {journeys.length > 0 && (
          <div data-el="journeysHeading">
            {journeysHeading && (
              <h3 className={`mb-3 inline-flex items-center gap-2 text-body-sm font-bold ${ink ? 'text-on-ink' : 'text-text'}`}>
                <Route className={`h-4 w-4 ${ink ? 'text-primary' : 'text-primary-strong'}`} aria-hidden />
                {journeysHeading}
              </h3>
            )}
            <ul className="space-y-3">
              {journeys.map((j) => (
                <PracticeRow key={j.id} item={j} hrefBase="journeys" fallbackEmoji="🧭" ink={ink} />
              ))}
            </ul>
          </div>
        )}
      </div>
    </InfoCard>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// 3g. SpaceCommunity -- the Space's LIVE Circles (block parity with the profile Circles tab).
// Reads the active circles off metadata (listCirclesForSpace); renders each as a
// linked card with its member count. HONEST-empty: nothing on the live page when the Space
// runs no active circles.
// ─────────────────────────────────────────────────────────────────────────────

export function SpaceCommunityBlock({
  eyebrow,
  heading,
  circles,
  allHref,
  ink,
}: {
  eyebrow?: string
  heading?: string
  circles: SpaceCircleItem[]
  /** The Space's public Circles tab. When set, the block ends in a link to it. */
  allHref?: string | null
  ink?: boolean
}) {
  if (circles.length === 0) return null
  return (
    <InfoCard ink={ink}>
      <CardTitle eyebrow={eyebrow} heading={heading} ink={ink} />
      <ul className="grid gap-3 sm:grid-cols-2">
        {circles.map((c) => (
          <li key={c.id}>
            <Link
              href={`/circles/${c.slug}`}
              className={`flex h-full flex-col rounded-xl border px-4 py-3 transition-colors ${
                ink
                  ? 'border-on-ink/10 bg-on-ink/5 hover:bg-on-ink/10'
                  : 'border-border/60 bg-surface/60 hover:border-primary/40 hover:bg-primary-bg/20'
              }`}
            >
              <span className={`truncate text-body-sm font-bold ${ink ? 'text-on-ink' : 'text-text'}`}>{c.name}</span>
              {c.about && (
                <span className={`mt-1 line-clamp-2 text-2xs ${ink ? 'text-on-ink-muted' : 'text-muted'}`}>{c.about}</span>
              )}
              <span className={`mt-2 inline-flex items-center gap-1.5 text-2xs font-semibold ${ink ? 'text-on-ink-muted' : 'text-muted'}`}>
                <Users className={`h-3.5 w-3.5 ${ink ? 'text-primary' : 'text-primary-strong'}`} aria-hidden />
                {c.memberCount.toLocaleString()} {c.memberCount === 1 ? 'member' : 'members'}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {allHref && (
        // "All circles", not "See all": this block shows a capped six and cannot honestly claim
        // there are more, so the link names its DESTINATION rather than a quantity.
        <Link
          href={allHref}
          className={`mt-3 inline-flex items-center gap-1 text-body-sm font-semibold ${
            ink ? 'text-on-ink hover:text-on-ink-muted' : 'text-primary-strong hover:text-primary'
          }`}
        >
          All circles
          <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
      )}
    </InfoCard>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// 3e. SpaceBooking -- a booking entry card. Reads the Space's booking capability off
// metadata: when the Space publishes availability it surfaces a plain "book a time" CTA to
// the book tab; when booking is off it renders NOTHING on the live page (honest, never an
// empty promise). The editor shows a placeholder either way so the operator can place it.
// ─────────────────────────────────────────────────────────────────────────────

export function SpaceBookingBlock({
  heading,
  body,
  ctaLabel,
  booking,
  ink,
  accent,
}: {
  heading?: string
  body?: string
  ctaLabel?: string
  booking?: SpaceBookingInfo
  ink?: boolean
  accent?: boolean
}) {
  // Honest: without a live booking capability (availability published), render nothing on the page.
  if (!booking?.enabled || !booking.href) return null
  return (
    <InfoCard ink={ink} className={accent && !ink ? 'border-primary/25 bg-primary-bg/40' : ''}>
      <div className="flex items-start gap-5" data-el-group>
        <span aria-hidden="true" className={`mt-0.5 flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${ink ? 'bg-on-ink/10 text-primary' : 'bg-primary-bg text-primary-strong'}`}>
          <CalendarCheck className="h-6 w-6" aria-hidden />
        </span>
        <div className="min-w-0 flex-1" data-el-group>
          {heading && (
            <h2 data-el="heading" className={`font-section text-lead font-bold tracking-tight ${ink ? 'text-on-ink' : 'text-text'}`}>{heading}</h2>
          )}
          {body && <p data-el="body" className={`mt-1.5 text-body-sm leading-relaxed ${ink ? 'text-on-ink-muted' : 'text-muted'}`}>{body}</p>}
          <div className="mt-5" data-el="ctaLabel">
            <CtaButton href={booking.href} label={ctaLabel || 'Book a time'} variant="primary" onInk={ink} withArrow />
          </div>
        </div>
      </div>
    </InfoCard>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. SpaceOfferings -- the services the space provides, rendered as a STOREFRONT
// card grid: each listed service shows its price, duration, deposit, and package,
// on top of the title + blurb. Operator authored; the editor placeholder shows
// when empty. PRIVATE services never render here (they are direct-link only).
// ─────────────────────────────────────────────────────────────────────────────

/** A block-level service item. The central catalog rows are full SpaceOfferings; a legacy inline block
 *  prop is just a { title, blurb }, which coerces cleanly (every pricing field is optional). */
type OfferingItem = Partial<SpaceOffering> & { title?: string; blurb?: string }

export function SpaceOfferingsBlock({
  eyebrow,
  heading,
  items,
  ink,
  editing,
  bookHref,
}: {
  eyebrow?: string
  heading?: string
  items: OfferingItem[]
  ink?: boolean
  /** Editor canvas only: keep an unfilled section visible + draggable there. */
  editing?: boolean
  /** The Space's booking tab, only when it is taking bookings: ONE Book action for the whole list. */
  bookHref?: string
}) {
  // Storefront: only LISTED services (visibility unset / 'listed') render publicly; private ones are
  // reachable by direct link only. A row still needs a title or blurb to be worth a card.
  const shown = items.filter((o) => isServiceListed(o as SpaceOffering) && (o.title || o.blurb))
  // Honest-empty on the LIVE page; the stub keeps the section placeable in the editor.
  if (shown.length === 0 && !editing) return null
  return (
    <div data-el-root>
      <CardTitle eyebrow={eyebrow} heading={heading} ink={ink} />
      {shown.length === 0 ? (
        <EditorStub label="Offerings" hint="Add the services this space provides" />
      ) : offeringsLayout(shown.length) === 'menu' ? (
        // A long list reads as a compact, grouped menu instead of a wall of cards.
        <OfferingsMenu items={shown} ink={ink} />
      ) : (
        <div data-el="items" className="grid gap-6 sm:grid-cols-2">
          {shown.map((o, i) => {
            const price = formatServicePrice(o as SpaceOffering)
            const duration = formatServiceDuration(o.durationMinutes)
            const deposit = formatServiceDeposit(o as SpaceOffering)
            const pkg = formatServicePackage(o as SpaceOffering)
            const meta = [duration, pkg].filter(Boolean)
            return (
              <div
                key={i}
                data-el={`items.${i}`}
                data-fq={ink ? undefined : 'offering'}
                className={`flex flex-col rounded-card border p-6 transition-shadow ${
                  ink ? 'border-on-ink/10 bg-on-ink/5' : 'border-border bg-surface shadow-sm hover:shadow-md'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  {o.title && (
                    <h3 data-fq={ink ? undefined : 'offering-title'} className={`text-body-lg font-bold tracking-tight ${ink ? 'text-on-ink' : 'text-text'}`}>{o.title}</h3>
                  )}
                  {price && (
                    <span
                      data-fq={ink ? undefined : 'offering-price'}
                      className={`shrink-0 rounded-pill px-2.5 py-1 text-body-sm font-semibold ${
                        ink ? 'bg-on-ink/10 text-on-ink' : 'bg-primary-bg text-primary-strong'
                      }`}
                    >
                      {price}
                    </span>
                  )}
                </div>
                {meta.length > 0 && (
                  <p data-fq={ink ? undefined : 'offering-meta'} className={`mt-1 text-meta font-medium ${ink ? 'text-on-ink-muted' : 'text-subtle'}`}>
                    {meta.join(' · ')}
                  </p>
                )}
                {o.blurb && (
                  <p data-fq={ink ? undefined : 'offering-blurb'} className={`mt-2 text-body-sm leading-relaxed ${ink ? 'text-on-ink-muted' : 'text-muted'}`}>{o.blurb}</p>
                )}
                {deposit && (
                  <p data-fq={ink ? undefined : 'offering-meta'} className={`mt-auto pt-3 text-meta ${ink ? 'text-on-ink-muted' : 'text-muted'}`}>{deposit}</p>
                )}
              </div>
            )
          })}
        </div>
      )}
      {bookHref && shown.length > 0 && (
        <div className="mt-6">
          <CtaButton href={bookHref} label="Book a service" variant="primary" onInk={ink} withArrow />
        </div>
      )}
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. SpaceContact -- contact + hours as an info card (address, hours, phone, email,
// links). Simple: a static-map link, never a heavy embedded map.
// ─────────────────────────────────────────────────────────────────────────────

export function SpaceContactBlock({
  eyebrow,
  heading,
  address,
  hours,
  phone,
  email,
  linkLabel,
  linkHref,
  ink,
  editing,
}: {
  eyebrow?: string
  heading?: string
  address?: string
  hours?: string
  phone?: string
  email?: string
  linkLabel?: string
  linkHref?: string
  ink?: boolean
  /** Editor canvas only: keep an unfilled section visible + draggable there. */
  editing?: boolean
}) {
  const rows: { el: string; icon: React.ReactNode; text: React.ReactNode }[] = []
  if (address) {
    const mapHref = `https://maps.google.com/?q=${encodeURIComponent(address)}`
    rows.push({
      el: 'address',
      icon: <MapPin className="h-4 w-4" aria-hidden />,
      text: (
        <a href={mapHref} className="hover:underline" target="_blank" rel="noreferrer">
          {address}
        </a>
      ),
    })
  }
  if (hours) rows.push({ el: 'hours', icon: <Clock className="h-4 w-4" aria-hidden />, text: hours })
  if (phone) rows.push({ el: 'phone', icon: <Phone className="h-4 w-4" aria-hidden />, text: <a href={`tel:${phone}`} className="hover:underline">{phone}</a> })
  if (email) rows.push({ el: 'email', icon: <Mail className="h-4 w-4" aria-hidden />, text: <a href={`mailto:${email}`} className="hover:underline">{email}</a> })
  if (linkHref) {
    // Stored-XSS guard: `website` is stored trim-only (profile-data), so an operator could save a
    // `javascript:`/`data:` URL that renders here on the PUBLIC profile. normalizeHttpUrl allows only
    // http/https (defaulting a bare host to https); an unsafe URL renders as plain text, never a live href.
    const safeLinkHref = normalizeHttpUrl(linkHref)
    rows.push({
      el: 'linkLabel',
      icon: <Link2 className="h-4 w-4" aria-hidden />,
      text: safeLinkHref ? (
        <a href={safeLinkHref} className="hover:underline" target="_blank" rel="noreferrer">{linkLabel || linkHref}</a>
      ) : (
        <span>{linkLabel || linkHref}</span>
      ),
    })
  }

  if (rows.length === 0) {
    // Honest-empty on the LIVE page; the stub keeps the section placeable in the editor.
    if (!editing) return null
    return (
      <div>
        <CardTitle eyebrow={eyebrow} heading={heading} ink={ink} />
        <EditorStub label="Contact" hint="Add an address, hours, and how to reach you" />
      </div>
    )
  }
  return (
    <InfoCard ink={ink}>
      <CardTitle eyebrow={eyebrow} heading={heading} ink={ink} />
      <ul className="space-y-3" data-el-group>
        {rows.map((r, i) => (
          // The row is a block whose icon + text sit in one inline-flex line, so the row follows the section's
          // own text-align: a centred (or right-aligned) section centres its icons too, at phone width as
          // well. A block-level flex row ignored text-align and kept the icons pinned left (LIVE-4625).
          <li key={i} data-el={r.el} className={`text-body-sm ${ink ? 'text-on-ink-muted' : 'text-muted'}`}>
            <span className="inline-flex max-w-full items-start gap-3 align-top" data-contact-row>
              <span className={`mt-0.5 shrink-0 ${ink ? 'text-primary' : 'text-primary-strong'}`}>{r.icon}</span>
              <span className="min-w-0 break-words">{r.text}</span>
            </span>
          </li>
        ))}
      </ul>
    </InfoCard>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// 6. SpaceTeam -- the people, as avatar cards. Two sources, shown together: real
// Frequency MEMBERS the operator picked from the network (each card LINKS to that
// person's profile at `/people/<handle>`), plus any MANUAL entries (name / role /
// photo) for people who are not on Frequency. The editor placeholder shows when empty.
// ─────────────────────────────────────────────────────────────────────────────

type TeamMember = { name?: string; role?: string; avatar?: string }

/** A resolved team card: a picked network member (with a profile link) or a manual entry (no link). */
type TeamCard = {
  name: string
  role?: string
  avatar?: string
  /** The member's profile path (`/people/<handle>`), or null for a manual, non-member entry. */
  href: string | null
}

function TeamAvatar({ card }: { card: TeamCard }) {
  if (card.avatar) {
    // eslint-disable-next-line @next/next/no-img-element -- member/operator avatar URL, resolved at render
    return <img src={avatarSrc(card.avatar)} alt="" className="mx-auto h-16 w-16 rounded-pill object-cover" style={avatarFocusStyle(card.avatar)} />
  }
  return (
    <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-pill bg-surface-elevated text-body-lg font-bold text-subtle">
      {getInitials(card.name)}
    </span>
  )
}

function TeamCardTile({ card, ink }: { card: TeamCard; ink?: boolean }) {
  const body = (
    <>
      <TeamAvatar card={card} />
      <div className={`mt-3 text-body-sm font-bold ${ink ? 'text-on-ink' : 'text-text'}`}>{card.name}</div>
      {card.role && <div className={`text-2xs ${ink ? 'text-on-ink-muted' : 'text-muted'}`}>{card.role}</div>}
    </>
  )
  // A picked member links to their profile; a manual entry is a plain card.
  if (card.href) {
    return (
      <InfoCard ink={ink} root={false} className="text-center transition-colors hover:border-primary/40">
        <Link href={card.href} className="block focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-xl">
          {body}
        </Link>
      </InfoCard>
    )
  }
  return (
    <InfoCard ink={ink} root={false} className="text-center">
      {body}
    </InfoCard>
  )
}

export function SpaceTeamBlock({
  eyebrow,
  heading,
  cards,
  ink,
  editing,
}: {
  eyebrow?: string
  heading?: string
  cards: TeamCard[]
  ink?: boolean
  /** Editor canvas only: keep an unfilled section visible + draggable there. */
  editing?: boolean
}) {
  // Honest-empty on the LIVE page; the stub keeps the section placeable in the editor.
  if (cards.length === 0 && !editing) return null
  return (
    <div data-el-root>
      <CardTitle eyebrow={eyebrow} heading={heading} ink={ink} />
      {cards.length === 0 ? (
        <EditorStub label="Team" hint="Introduce the people behind this space" />
      ) : (
        <div data-el="members" className="grid gap-6 grid-cols-2 sm:grid-cols-3">
          {cards.map((card, i) => (
            <div key={i} data-el={`members.${i}`} className="contents"><TeamCardTile card={card} ink={ink} /></div>
          ))}
        </div>
      )}
    </div>
  )
}

/** Merge the picked network members (resolved to live cards, linked to their profile) with the manual
 *  entries (name / role / photo fallbacks for non-members). Picked members lead; manual entries follow.
 *  `teamPicks` is the render-path lookup keyed by profile id; absent in the editor canvas. */
function buildTeamCards(
  memberIds: string[],
  members: TeamMember[],
  teamPicks?: Record<string, SpaceTeamMember>,
): TeamCard[] {
  const picked: TeamCard[] = memberIds
    .map((id) => teamPicks?.[id])
    .filter((m): m is SpaceTeamMember => Boolean(m))
    .map((m) => ({
      name: m.name,
      role: m.role || undefined,
      avatar: m.avatarUrl || undefined,
      href: m.handle ? `/people/${m.handle}` : null,
    }))
  const manual: TeamCard[] = members
    .filter((m) => m.name || m.role)
    .map((m) => ({ name: m.name || '', role: m.role || undefined, avatar: m.avatar || undefined, href: null }))
  return [...picked, ...manual]
}

// ─────────────────────────────────────────────────────────────────────────────
// 7. SpaceCTA -- a tasteful conversion band (a card with a headline + one button),
// NOT a full-bleed marketing hero.
// ─────────────────────────────────────────────────────────────────────────────

export function SpaceCTABlock({
  heading,
  body,
  ctaLabel,
  ctaHref,
  ink,
  accent,
}: {
  heading?: string
  body?: string
  ctaLabel?: string
  ctaHref?: string
  ink?: boolean
  accent?: boolean
}) {
  // A button needs BOTH a label and a destination (ADR-1125). The old gate was `ctaLabel` alone with
  // `href={ctaHref || '#'}`, which drew a button that went nowhere whenever the link field was blank —
  // the defect that shipped '#' to all 18 Space micro-sites. MediaText already gates on both
  // (blocks/media.tsx `ctaLabel && ctaHref`); this is the same rule.
  const hasCta = Boolean(ctaLabel && ctaHref)
  if (!heading && !hasCta) return null
  return (
    <InfoCard ink={ink} className={`text-center${accent ? ' border-primary/30 bg-primary-bg/30' : ''}`}>
      {heading && <h2 data-el="heading" className={`font-section text-lead font-bold ${ink ? 'text-on-ink' : 'text-text'}`}><InlineText text={heading} /></h2>}
      {body && <p data-el="body" className={`mx-auto mt-2 max-w-xl text-body-sm leading-relaxed ${ink ? 'text-on-ink-muted' : 'text-muted'}`}>{body}</p>}
      {hasCta && (
        <div className="mt-5 flex justify-center" data-el="ctaLabel">
          <CtaButton href={ctaHref as string} label={ctaLabel as string} variant="primary" onInk={ink} withArrow />
        </div>
      )}
    </InfoCard>
  )
}

// ── SpaceAction: the PLACEABLE ACTION HOOK. A block that surfaces the Space's PRIMARY action (book /
// join / donate / enroll / tickets, by type) as a prominent CTA the operator can drop on ANY page. It
// reads the live primary CTA off metadata (`identity.primaryCta` — the label by type + the reserved
// /book action page href), so it always points at the real transactional surface without importing any
// server/transactional code into the block (build-trap-safe). The operator can override the heading /
// body / button label; unset falls back to the type's default action label.
export function SpaceActionBlock({
  eyebrow,
  heading,
  body,
  ctaLabel,
  href,
  ink,
  accent,
}: {
  eyebrow?: string
  heading?: string
  body?: string
  ctaLabel: string
  href: string
  ink?: boolean
  accent?: boolean
}) {
  return (
    <InfoCard ink={ink} className={`text-center${accent ? ' border-primary/30 bg-primary-bg/30' : ''}`}>
      <CardTitle eyebrow={eyebrow} heading={heading} ink={ink} />
      {body && (
        <p data-el="body" className={`mx-auto mt-2 max-w-xl text-body-sm leading-relaxed ${ink ? 'text-on-ink-muted' : 'text-muted'}`}>
          {body}
        </p>
      )}
      <div className="mt-5 flex justify-center" data-el="ctaLabel">
        <CtaButton href={href} label={ctaLabel} variant="primary" onInk={ink} withArrow />
      </div>
    </InfoCard>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// 8. SpaceSectionTitle -- a website-style large section title. Standalone titling
// element (eyebrow kicker + big heading + optional lead), distinct from the small
// in-card CardTitle. Use it to break a long page into named chapters. No card, no
// anchor wrapper (it is a heading, not a section). Honest-empty: nothing on the live
// page without a heading; a stub in the editor.
// ─────────────────────────────────────────────────────────────────────────────

export function SpaceSectionTitleBlock({
  eyebrow,
  heading,
  subheading,
  align,
  ink,
  editing,
}: {
  eyebrow?: string
  heading?: string
  subheading?: string
  align?: string
  ink?: boolean
  /** Editor canvas only: keep an unfilled section visible + draggable there. */
  editing?: boolean
}) {
  if (!heading) {
    if (!editing) return null
    return <EditorStub label="Section title" hint="Add a large heading to break the page into chapters" />
  }
  const centered = align === 'center'
  return (
    <div data-el-root className={centered ? 'text-center' : ''}>
      {eyebrow && (
        <p data-el="eyebrow" className={`font-eyebrow text-2xs font-bold uppercase tracking-eyebrow ${ink ? 'text-primary' : 'text-primary-strong'}`}>
          {eyebrow}
        </p>
      )}
      <h2 data-el="heading" className={`font-section mt-1.5 text-display-h3 font-bold tracking-tight ${ink ? 'text-on-ink' : 'text-text'}`}>
        {heading}
      </h2>
      {subheading && (
        <p
          data-el="subheading"
          className={`mt-3 max-w-2xl text-body leading-relaxed ${centered ? 'mx-auto' : ''} ${
            ink ? 'text-on-ink-muted' : 'text-muted'
          }`}
        >
          {subheading}
        </p>
      )}
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// 9. SpaceCallout -- a website-style callout / banner. Bolder than the quiet SpaceCTA
// card: a filled accent band (primary-bg surface, generous padding) with a heading, a
// lead body, and one optional button. Use it as a prominent conversion moment. Honest-
// empty: nothing on the live page without a heading or a button; a stub in the editor.
// ─────────────────────────────────────────────────────────────────────────────

export function SpaceCalloutBlock({
  eyebrow,
  heading,
  body,
  ctaLabel,
  ctaHref,
  align,
  ink,
  editing,
}: {
  eyebrow?: string
  heading?: string
  body?: string
  ctaLabel?: string
  ctaHref?: string
  align?: string
  ink?: boolean
  /** Editor canvas only: keep an unfilled section visible + draggable there. */
  editing?: boolean
}) {
  // A button needs BOTH a label and a destination (ADR-1125). See SpaceCTABlock above: the old gate
  // was `ctaLabel` alone with `href={ctaHref || '#'}`, so a blank link field still drew a button and
  // silently substituted '#'. That is why every one of the 18 seeded Space micro-sites shipped a
  // "Get in touch" button that did nothing, and why seeding an EMPTY ctaHref would not have removed it.
  const hasCta = Boolean(ctaLabel && ctaHref)
  if (!heading && !hasCta) {
    if (!editing) return null
    return <EditorStub label="Callout" hint="Add a bold banner with a heading and a button" />
  }
  const centered = align === 'center'
  return (
    <div
      data-el-root
      className={`rounded-card border p-8 sm:p-10 ${ink ? 'border-on-ink/15 bg-on-ink/5' : 'border-primary/25 bg-primary-bg'} ${
        centered ? 'text-center' : ''
      }`}
    >
      {eyebrow && (
        <p data-el="eyebrow" className={`font-eyebrow text-2xs font-bold uppercase tracking-eyebrow ${ink ? 'text-primary' : 'text-primary-strong'}`}>
          {eyebrow}
        </p>
      )}
      {heading && (
        <h2 data-el="heading" className={`font-section mt-1.5 text-page-title font-bold tracking-tight ${ink ? 'text-on-ink' : 'text-text'}`}>{heading}</h2>
      )}
      {body && (
        <p
          data-el="body"
          className={`mt-3 max-w-2xl text-body leading-relaxed ${centered ? 'mx-auto' : ''} ${
            ink ? 'text-on-ink-muted' : 'text-muted'
          }`}
        >
          {body}
        </p>
      )}
      {hasCta && (
        <div data-el="ctaLabel" className={`mt-6 flex ${centered ? 'justify-center' : ''}`}>
          <CtaButton href={ctaHref as string} label={ctaLabel as string} variant="primary" onInk={ink} withArrow />
        </div>
      )}
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// 10. SpaceBusiness -- a "business presence" strip: operator-authored social/business
// links, an optional star rating, and an optional review count, laid out like a
// LinkedIn / Facebook / Yelp business header. Operator-authored (no external API), so
// it stays client-safe. Honest-empty: nothing on the live page without at least one
// valid link or a valid rating; a stub in the editor.
// ─────────────────────────────────────────────────────────────────────────────

type BusinessLink = { platform?: string; url?: string }

// Platform -> proper-noun label + an icon. This lucide build ships no brand marks, so we use neutral
// icons (a globe for web destinations, a play glyph for video, a link for everything else) rather than
// a wrong logo. The proper-noun label carries the platform's identity.
const BUSINESS_PLATFORM_META: Record<string, { label: string; icon: React.ComponentType<{ className?: string }> }> = {
  website: { label: 'Website', icon: Globe },
  linkedin: { label: 'LinkedIn', icon: Link2 },
  facebook: { label: 'Facebook', icon: Link2 },
  instagram: { label: 'Instagram', icon: Link2 },
  x: { label: 'X', icon: Link2 },
  youtube: { label: 'YouTube', icon: Video },
  tiktok: { label: 'TikTok', icon: Link2 },
  substack: { label: 'Substack', icon: Link2 },
  threads: { label: 'Threads', icon: Link2 },
  yelp: { label: 'Yelp', icon: Link2 },
  google: { label: 'Google', icon: Globe },
  insighttimer: { label: 'Insight Timer', icon: Sparkles },
  spotify: { label: 'Spotify', icon: Music },
}

export function SpaceBusinessBlock({
  eyebrow,
  heading,
  rating,
  ratingCount,
  links,
  ink,
  editing,
}: {
  eyebrow?: string
  heading?: string
  rating?: string
  ratingCount?: string
  links: BusinessLink[]
  ink?: boolean
  /** Editor canvas only: keep an unfilled section visible + draggable there. */
  editing?: boolean
}) {
  const shownLinks = links.filter((l) => (l.url || '').trim())
  const ratingNum = Number(rating)
  const hasRating = Number.isFinite(ratingNum) && ratingNum > 0
  if (shownLinks.length === 0 && !hasRating) {
    // Honest-empty on the LIVE page; the stub keeps the section placeable in the editor.
    if (!editing) return null
    return (
      <div>
        <CardTitle eyebrow={eyebrow} heading={heading} ink={ink} />
        <EditorStub label="Business presence" hint="Add your social links and an optional rating" />
      </div>
    )
  }
  const filled = Math.round(Math.min(5, Math.max(0, ratingNum)))
  return (
    <InfoCard ink={ink}>
      <CardTitle eyebrow={eyebrow} heading={heading} ink={ink} />
      {hasRating && (
        <div data-el="rating" className="mb-6 flex flex-wrap items-center gap-3">
          <span className={`text-3xl font-bold tracking-tight ${ink ? 'text-on-ink' : 'text-text'}`}>
            {ratingNum.toLocaleString()}
          </span>
          <span className="flex items-center gap-0.5" aria-hidden>
            {Array.from({ length: 5 }).map((_, i) => (
              <Star
                key={i}
                className={`h-5 w-5 ${
                  i < filled ? 'fill-primary text-primary' : ink ? 'text-on-ink/25' : 'text-border-strong'
                }`}
              />
            ))}
          </span>
          {ratingCount && <span className={`text-body-sm ${ink ? 'text-on-ink-muted' : 'text-subtle'}`}>{ratingCount}</span>}
        </div>
      )}
      {shownLinks.length > 0 && (
        <div data-el="links" className="flex flex-wrap gap-2">
          {shownLinks.map((l, i) => {
            const meta = BUSINESS_PLATFORM_META[l.platform || 'website'] ?? BUSINESS_PLATFORM_META.website
            const Icon = meta.icon
            // Stored-XSS guard: social `url`s are stored trim-only, so drop any that isn't a safe
            // http/https link (a `javascript:`/`data:` URL never reaches the public href).
            const safeHref = normalizeHttpUrl(l.url as string)
            if (!safeHref) return null
            return (
              <a
                key={i}
                href={safeHref}
                target="_blank"
                rel="noreferrer"
                className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-body-sm font-semibold transition-colors ${
                  ink
                    ? 'border-on-ink/10 bg-on-ink/5 text-on-ink hover:bg-on-ink/10'
                    : 'border-border/60 bg-surface/60 text-text hover:border-primary/40 hover:bg-primary-bg/20'
                }`}
              >
                <Icon className={`h-4 w-4 ${ink ? 'text-primary' : 'text-primary-strong'}`} aria-hidden />
                {meta.label}
              </a>
            )
          })}
        </div>
      )}
    </InfoCard>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// Shared field atoms for the operator-authored list blocks.
// ─────────────────────────────────────────────────────────────────────────────

const offeringArrayField = {
  type: 'array' as const,
  label: 'Offerings',
  arrayFields: {
    title: { type: 'text' as const, label: 'Title' },
    blurb: { type: 'textarea' as const, label: 'Short blurb' },
  },
  defaultItemProps: { title: '', blurb: '' },
}

const teamArrayField = {
  type: 'array' as const,
  label: 'People',
  arrayFields: {
    name: { type: 'text' as const, label: 'Name' },
    role: { type: 'text' as const, label: 'Role' },
    // Loom-backed: an avatar is picked from (or uploaded into) the shared Loom, so it is catalogued
    // and resolves through the Loom the same way everywhere.
    avatar: loomSquareImageField,
  },
  defaultItemProps: { name: '', role: '', avatar: '' },
}

// The operator-authored stat picker: an ordered list of chosen metrics + optional label overrides.
const statChoiceArrayField = {
  type: 'array' as const,
  label: 'Metrics',
  arrayFields: {
    metric: {
      type: 'select' as const,
      label: 'Metric',
      options: [
        { label: 'Members', value: 'members' },
        { label: 'Clients', value: 'clients' },
        { label: 'Offerings', value: 'offerings' },
        { label: 'Upcoming sessions', value: 'sessions' },
        { label: 'Practices', value: 'practices' },
        { label: 'Circles', value: 'circles' },
      ],
    },
    label: { type: 'text' as const, label: 'Label override (optional)' },
  },
  defaultItemProps: { metric: 'members', label: '' },
}

// The operator-authored quick-links list (label + href per row).
const quickLinkArrayField = {
  type: 'array' as const,
  label: 'Links',
  arrayFields: {
    label: { type: 'text' as const, label: 'Label' },
    href: { type: 'text' as const, label: 'URL' },
  },
  defaultItemProps: { label: '', href: '' },
}

// The operator-authored business/social links list (platform + url per row). Each platform
// maps to a proper-noun label + a brand-appropriate icon at render time.
const businessLinkArrayField = {
  type: 'array' as const,
  label: 'Links',
  arrayFields: {
    platform: {
      type: 'select' as const,
      label: 'Platform',
      options: [
        { label: 'Website', value: 'website' },
        { label: 'LinkedIn', value: 'linkedin' },
        { label: 'Facebook', value: 'facebook' },
        { label: 'Instagram', value: 'instagram' },
        { label: 'X', value: 'x' },
        { label: 'YouTube', value: 'youtube' },
        { label: 'TikTok', value: 'tiktok' },
        { label: 'Substack', value: 'substack' },
        { label: 'Threads', value: 'threads' },
        { label: 'Yelp', value: 'yelp' },
        { label: 'Google', value: 'google' },
        { label: 'Insight Timer', value: 'insighttimer' },
        { label: 'Spotify', value: 'spotify' },
      ],
    },
    url: { type: 'text' as const, label: 'URL' },
  },
  defaultItemProps: { platform: 'website', url: '' },
}

// ─────────────────────────────────────────────────────────────────────────────
// SpaceLayout -- the FB-business-page region shell. Two slots (main + side) laid out
// as a boxed two-column grid (or a single stacked column), so the profile reads like a
// Facebook business page: an identity header on top, then clean boxed cards arranged in
// a main column with a narrow side rail. Pure presentation; the operator drags the card
// blocks into the slots. On mobile the grid collapses to one column.
// ─────────────────────────────────────────────────────────────────────────────

type SlotComponent = React.ComponentType<Record<string, never>>

function SpaceLayoutRegion({
  layout,
  sideSticky,
  Main,
  Side,
}: {
  layout: string
  sideSticky: boolean
  Main: SlotComponent
  Side: SlotComponent
}) {
  // The standardized rhythm for the profile blocks:
  //  - NO outer `py` here: the PAGE owns the vertical rhythm now (the config root adds page padding on
  //    space pages), so a SpaceLayout region — whether it wraps the whole page under the `main-rail`
  //    preset or sits mid-flow as an operator block — never double-pads.
  //  - MAIN sections get the generous stack (`space-y-14`): each is a full content section and needs
  //    clear separation to read as its own chapter.
  //  - the SIDE rail gets a tighter stack (`space-y-6`): its cards are compact facts (highlights,
  //    about, contact) that read as one grouped info column, business-page style.
  //  - the two-column grid gap sits between the two (`gap-10 lg:gap-14`) so the columns read distinct.
  const MAIN_STACK = 'space-y-14'
  const SIDE_STACK = 'space-y-6'
  if (layout === 'stacked') {
    return (
      <section className="w-full">
        <div className={MAIN_STACK}>
          <Main />
        </div>
      </section>
    )
  }
  const sideFirst = layout === 'side-main'
  const asideClass = [
    SIDE_STACK,
    sideFirst ? 'lg:order-first' : '',
    sideSticky ? 'lg:sticky lg:top-24 lg:self-start' : '',
  ]
    .filter(Boolean)
    .join(' ')
  return (
    <section className="w-full">
      <div className="grid gap-10 lg:grid-cols-3 lg:gap-14">
        <div className={`${MAIN_STACK} lg:col-span-2`}>
          <Main />
        </div>
        <aside className={asideClass}>
          <Side />
        </aside>
      </div>
    </section>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// SpaceArrangement -- the PRESET-DRIVEN region the layout templates render into
// (lib/spaces/layout-presets.ts applyLayoutPreset). Never placed by hand in the
// palette (it is not listed in a category); the pure display transform wraps a page's
// flat content into ONE of these at render time so a template can arrange the same
// content without ever touching it. Three variants + an optional full-width header row:
//   - main-side    a wide main column (2fr) beside a narrower side rail (1fr).
//   - two-equal    two equal columns.
//   - three-equal  three equal columns.
// The header slot, when present, spans full width above the grid. Pure presentation; the
// blocks live in the slots. On mobile every grid collapses to one column.
// ─────────────────────────────────────────────────────────────────────────────

function SpaceArrangementRegion({
  variant,
  hasHeader,
  sideSticky,
  Header,
  Main,
  Side,
  Col3,
}: {
  variant: string
  hasHeader: boolean
  sideSticky: boolean
  Header: SlotComponent
  Main: SlotComponent
  Side: SlotComponent
  Col3: SlotComponent
}) {
  // Same rhythm scale as SpaceLayoutRegion: MAIN sections get the generous stack, the fact rail a
  // tighter one, equal content columns a middle stack. The page owns the outer vertical rhythm.
  const MAIN_STACK = 'space-y-14'
  const SIDE_STACK = 'space-y-6'
  const COL_STACK = 'space-y-10'

  let grid: React.ReactNode
  if (variant === 'three-equal') {
    grid = (
      <div className="grid gap-10 lg:grid-cols-3 lg:gap-14">
        <div className={COL_STACK}><Main /></div>
        <div className={COL_STACK}><Side /></div>
        <div className={COL_STACK}><Col3 /></div>
      </div>
    )
  } else if (variant === 'two-equal') {
    grid = (
      <div className="grid gap-10 md:grid-cols-2 md:gap-14">
        <div className={COL_STACK}><Main /></div>
        <div className={COL_STACK}><Side /></div>
      </div>
    )
  } else {
    // main-side (2fr : 1fr) with an optional sticky fact rail — the business-page split.
    const asideClass = [SIDE_STACK, sideSticky ? 'lg:sticky lg:top-24 lg:self-start' : '']
      .filter(Boolean)
      .join(' ')
    grid = (
      <div className="grid gap-10 lg:grid-cols-3 lg:gap-14">
        <div className={`${MAIN_STACK} lg:col-span-2`}><Main /></div>
        <aside className={asideClass}><Side /></aside>
      </div>
    )
  }

  return (
    <section className="w-full">
      {hasHeader ? (
        <div className="space-y-12 sm:space-y-14">
          <div className={MAIN_STACK}><Header /></div>
          {grid}
        </div>
      ) : (
        grid
      )}
    </section>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// ComponentConfig map -- exported as profileComponents
// ─────────────────────────────────────────────────────────────────────────────

export const profileComponents: Record<string, ComponentConfig> = {
  // PRESET-ONLY region (see SpaceArrangementRegion). Registered so <Render> can render the template
  // transform's output, but deliberately NOT added to a left-bar category, so it stays out of the
  // operator's block palette.
  SpaceArrangement: {
    label: 'Arranged layout',
    fields: {
      variant: {
        type: 'select',
        label: 'Variant',
        options: [
          { label: 'Main and side', value: 'main-side' },
          { label: 'Two columns', value: 'two-equal' },
          { label: 'Three columns', value: 'three-equal' },
        ],
      },
      hasHeader: {
        type: 'radio',
        label: 'Header row',
        options: [
          { label: 'Yes', value: 'yes' },
          { label: 'No', value: 'no' },
        ],
      },
      sideSticky: {
        type: 'radio',
        label: 'Sticky side',
        options: [
          { label: 'Yes', value: 'yes' },
          { label: 'No', value: 'no' },
        ],
      },
      header: { type: 'slot' },
      main: { type: 'slot' },
      side: { type: 'slot' },
      col3: { type: 'slot' },
    },
    defaultProps: {
      variant: 'main-side',
      hasHeader: 'no',
      sideSticky: 'no',
      header: [],
      main: [],
      side: [],
      col3: [],
    },
    render: ({ variant, hasHeader, sideSticky, header: Header, main: Main, side: Side, col3: Col3 }) => (
      <SpaceArrangementRegion
        variant={variant as string}
        hasHeader={hasHeader === 'yes'}
        sideSticky={sideSticky === 'yes'}
        Header={Header as SlotComponent}
        Main={Main as SlotComponent}
        Side={Side as SlotComponent}
        Col3={Col3 as SlotComponent}
      />
    ),
  },

  SpaceLayout: {
    label: 'Layout box (main + side)',
    fields: {
      layout: {
        type: 'select',
        label: 'Layout',
        options: [
          { label: 'Main + side', value: 'main-side' },
          { label: 'Side + main', value: 'side-main' },
          { label: 'Single column', value: 'stacked' },
        ],
      },
      sideSticky: {
        type: 'radio',
        label: 'Sticky side',
        options: [
          { label: 'Yes', value: 'yes' },
          { label: 'No', value: 'no' },
        ],
      },
      main: { type: 'slot' },
      side: { type: 'slot' },
    },
    defaultProps: {
      layout: 'main-side',
      sideSticky: 'no',
      main: [],
      side: [],
    },
    render: ({ layout, sideSticky, main: Main, side: Side }) => (
      <SpaceLayoutRegion
        layout={layout as string}
        sideSticky={sideSticky === 'yes'}
        Main={Main as SlotComponent}
        Side={Side as SlotComponent}
      />
    ),
  },

  SpaceIdentityHeader: {
    label: 'Identity header (cover + logo)',
    fields: {
      style: {
        type: 'radio',
        label: 'Style',
        options: [
          { label: 'Header', value: 'header' },
          { label: 'Hero', value: 'hero' },
        ],
      },
      coverOverride: { ...loomImageField, label: 'Cover override (optional)' },
      logoOverride: { ...loomSquareImageField, label: 'Logo override (optional)' },
      focal: {
        type: 'select',
        label: 'Cover focal point',
        options: [
          { label: 'Center', value: 'center' },
          { label: 'Top', value: 'top' },
          { label: 'Bottom', value: 'bottom' },
        ],
      },
      height: {
        type: 'select',
        label: 'Cover height',
        options: [
          { label: 'Short', value: 'short' },
          { label: 'Medium', value: 'medium' },
          { label: 'Tall', value: 'tall' },
        ],
      },
      showFollow: {
        type: 'radio',
        label: 'Show follow',
        options: [
          { label: 'Yes', value: 'yes' },
          { label: 'No', value: 'no' },
        ],
      },
    },
    defaultProps: {
      style: 'header',
      coverOverride: '',
      logoOverride: '',
      focal: 'center',
      height: 'medium',
      showFollow: 'yes',
    },
    render: ({ style, coverOverride, logoOverride, focal, height, showFollow, puck }) => {
      const identity = identityFrom(puck)
      if (!identity) {
        // No identity to render: a placeholder in the editor, nothing at all on a live page.
        if (!puck?.isEditing) return <></>
        return <div className="w-full pt-4"><EditorStub label="Identity header" hint="The space cover, logo, and name show on the live page" /></div>
      }
      return (
        <SpaceIdentityHeaderBlock
          identity={identity}
          style={style as string}
          coverOverride={(coverOverride as string) || undefined}
          logoOverride={(logoOverride as string) || undefined}
          focal={focal as string}
          height={height as string}
          showFollow={showFollow === 'yes'}
        />
      )
    },
  },

  SpaceAbout: {
    label: 'About card',
    fields: {
      eyebrow: { type: 'text', label: 'Eyebrow (optional)' },
      heading: { type: 'text', label: 'Heading' },
      body: { type: 'textarea', label: 'Story' },
    },
    defaultProps: {
      eyebrow: 'About',
      heading: 'Our story',
      body: 'Tell people who you are and what to expect.',
    },
    render: ({ eyebrow, heading, body, puck }) => (
      <AnchorSection anchor="about">
        <SpaceAboutBlock
          eyebrow={(eyebrow as string) || undefined}
          heading={(heading as string) || undefined}
          // Central story wins (single source): the About body comes from the Business Info form,
          // falling back to this block's own inline copy only when the central story is empty.
          body={mergeField(body as string, profileFrom(puck)?.about)}
          editing={puck?.isEditing}
        />
      </AnchorSection>
    ),
  },

  SpaceHighlights: {
    label: 'Highlights (live)',
    fields: {},
    defaultProps: {},
    render: ({ puck }) => {
      const highlights = highlightsFrom(puck)
      // Honest at day zero: a Space with no positive counts yet resolves to an EMPTY
      // highlight set on the LIVE page too, so the stub can only be gated on isEditing.
      if (highlights.length === 0) {
        if (!puck?.isEditing) return <></>
        return <EditorStub label="Highlights" hint="Your live counts show on the live page" />
      }
      return <SpaceHighlightsBlock highlights={highlights} />
    },
  },

  SpaceStats: {
    label: 'Stats (live, choose metrics)',
    fields: {
      eyebrow: { type: 'text', label: 'Eyebrow (optional)' },
      heading: { type: 'text', label: 'Heading (optional)' },
      metrics: statChoiceArrayField,
    },
    defaultProps: {
      eyebrow: '',
      heading: 'By the numbers',
      metrics: [
        { metric: 'members', label: '' },
        { metric: 'offerings', label: '' },
        { metric: 'sessions', label: '' },
      ],
    },
    render: ({ eyebrow, heading, metrics, puck }) => {
      const stats = statsFrom(puck)
      const choices = (metrics as StatChoice[]) ?? []
      // "Nothing to show" is what the BLOCK would render, not whether metadata arrived: a chosen
      // metric that resolves to zero is dropped (selectSpaceStats), so a Space can carry a full
      // stat set and still render nothing. Placeholder in the editor, nothing on the live page.
      if (selectSpaceStats(choices, stats).length === 0) {
        if (!puck?.isEditing) return <></>
        return (
          <div>
            <CardTitle eyebrow={(eyebrow as string) || undefined} heading={(heading as string) || undefined} />
            <EditorStub label="Stats" hint="Your chosen live counts show on the live page" />
          </div>
        )
      }
      return (
        <SpaceStatsBlock
          eyebrow={(eyebrow as string) || undefined}
          heading={(heading as string) || undefined}
          choices={choices}
          stats={stats}
        />
      )
    },
  },

  SpaceQuickLinks: {
    label: 'Quick links',
    fields: {
      eyebrow: { type: 'text', label: 'Eyebrow (optional)' },
      heading: { type: 'text', label: 'Heading (optional)' },
      links: quickLinkArrayField,
    },
    defaultProps: {
      eyebrow: '',
      heading: 'Quick links',
      links: [],
    },
    render: ({ eyebrow, heading, links, puck }) => (
      <SpaceQuickLinksBlock
        eyebrow={(eyebrow as string) || undefined}
        heading={(heading as string) || undefined}
        links={(links as QuickLink[]) ?? []}
        editing={puck?.isEditing}
      />
    ),
  },

  SpaceEvents: {
    label: 'Upcoming events (live)',
    fields: {
      eyebrow: { type: 'text', label: 'Eyebrow (optional)' },
      heading: { type: 'text', label: 'Heading' },
      max: {
        type: 'select',
        label: 'How many to show',
        options: [
          { label: 'Up to 3', value: '3' },
          { label: 'Up to 5', value: '5' },
          { label: 'Up to 8', value: '8' },
        ],
      },
    },
    defaultProps: {
      eyebrow: 'On the calendar',
      heading: 'Upcoming events',
      max: '5',
    },
    render: ({ eyebrow, heading, max, puck }) => {
      const events = eventsFrom(puck)
      if (events.length === 0) {
        // Editor keeps the section placeable; the LIVE page renders nothing (honest-empty).
        if (!puck?.isEditing) return <></>
        return (
          <div>
            <CardTitle eyebrow={(eyebrow as string) || undefined} heading={(heading as string) || undefined} />
            <EditorStub label="Upcoming events" hint="Your upcoming events show on the live page" />
          </div>
        )
      }
      return (
        <AnchorSection anchor="events">
          <SpaceEventsBlock
            eyebrow={(eyebrow as string) || undefined}
            heading={(heading as string) || undefined}
            events={events}
            max={Number(max) || 5}
          />
        </AnchorSection>
      )
    },
  },

  SpacePractices: {
    label: 'Practices + journeys (live)',
    fields: {
      eyebrow: { type: 'text', label: 'Eyebrow (optional)' },
      heading: { type: 'text', label: 'Heading (optional)' },
      practicesHeading: { type: 'text', label: 'Practices label' },
      journeysHeading: { type: 'text', label: 'Journeys label' },
      only: { type: 'text', label: 'Only journeys whose title has this word, or whose category is this (e.g. Creator Lab; optional)' },
    },
    defaultProps: {
      eyebrow: 'Start here',
      heading: 'Practices and journeys',
      practicesHeading: 'Practices to start',
      journeysHeading: 'Journeys to begin',
      only: '',
    },
    render: ({ eyebrow, heading, practicesHeading, journeysHeading, only, puck }) => {
      // `only` narrows the journeys to titles carrying the word, or to the category it names exactly
      // (case-insensitive), so a Creator Lab page can list its courses by category.
      const all = practicesFrom(puck)
      const data = all ? { ...all, journeys: filterJourneysByOnly(all.journeys, only) } : all
      // Placeholder in the editor, nothing on the live page. Gated on what the block would
      // RENDER (SpacePracticesBlock returns null for an empty pair), not on whether metadata
      // arrived: the Space page editor injects the real rows, so an operator with no practices
      // yet used to see a silently blank section.
      if (!data || (data.practices?.length ?? 0) + (data.journeys?.length ?? 0) === 0) {
        if (!puck?.isEditing) return <></>
        return (
          <div>
            <CardTitle eyebrow={(eyebrow as string) || undefined} heading={(heading as string) || undefined} />
            <EditorStub label="Practices and journeys" hint="This space's practices and journeys show on the live page" />
          </div>
        )
      }
      return (
        <AnchorSection anchor="practices">
          <SpacePracticesBlock
            eyebrow={(eyebrow as string) || undefined}
            heading={(heading as string) || undefined}
            practicesHeading={(practicesHeading as string) || undefined}
            journeysHeading={(journeysHeading as string) || undefined}
            data={data}
          />
        </AnchorSection>
      )
    },
  },

  // The stored TYPE KEY stays `SpaceCommunity` — 18 live layouts name it and check:stored-blocks
  // is the gate that notices a retired key (ADR-1091 C3.1). Label, anchor, and eyebrow only.
  SpaceCommunity: {
    label: 'Circles',
    fields: {
      eyebrow: { type: 'text', label: 'Eyebrow (optional)' },
      heading: { type: 'text', label: 'Heading (optional)' },
      layout: { type: 'select', label: 'Shape on a website page', options: [{ label: 'Finder (filter and pick)', value: 'finder' }, { label: 'Grid (a card per circle)', value: 'grid' }] },
      seatNoun: { type: 'text', label: 'What a seat count names in the grid (e.g. members)' },
    },
    defaultProps: {
      eyebrow: 'Join in',
      heading: 'Circles',
      layout: 'finder',
      seatNoun: '',
    },
    render: ({ eyebrow, heading, puck }) => {
      const circles = communityFrom(puck)
      // Placeholder in the editor, nothing on the live page (SpaceCommunityBlock returns null
      // for an empty list, so an empty list is "nothing to show" on both surfaces).
      if (!circles || circles.length === 0) {
        if (!puck?.isEditing) return <></>
        return (
          <div>
            <CardTitle eyebrow={(eyebrow as string) || undefined} heading={(heading as string) || undefined} />
            <EditorStub label="Circles" hint="This space's circles show on the live page" />
          </div>
        )
      }
      return (
        <AnchorSection anchor="circles">
          <SpaceCommunityBlock
            eyebrow={(eyebrow as string) || undefined}
            heading={(heading as string) || undefined}
            circles={circles}
            allHref={communityHrefFrom(puck)}
          />
        </AnchorSection>
      )
    },
  },

  SpaceBooking: {
    label: 'Booking call to action',
    fields: {
      heading: { type: 'text', label: 'Heading' },
      body: { type: 'textarea', label: 'Body (optional)' },
      ctaLabel: { type: 'text', label: 'Button label' },
      accent: {
        type: 'radio',
        label: 'Accent surface',
        options: [
          { label: 'Yes', value: 'yes' },
          { label: 'No', value: 'no' },
        ],
      },
    },
    defaultProps: {
      heading: 'Book a time',
      body: 'Pick a slot that works for you and reserve it in a couple of taps.',
      ctaLabel: 'Book a time',
      accent: 'yes',
    },
    render: ({ heading, body, ctaLabel, accent, puck }) => {
      const booking = bookingFrom(puck)
      // Placeholder in the editor, nothing on the live page. Gated on the same condition
      // SpaceBookingBlock uses to render nothing (bookings off, or no booking href), so the
      // operator sees the section in the canvas before availability is published.
      if (!booking?.enabled || !booking.href) {
        if (!puck?.isEditing) return <></>
        return (
          <EditorStub label="Booking" hint="Shows a booking button when this space is taking bookings" />
        )
      }
      return (
        <AnchorSection anchor="book">
          <SpaceBookingBlock
            heading={(heading as string) || undefined}
            body={(body as string) || undefined}
            ctaLabel={(ctaLabel as string) || undefined}
            booking={booking}
            accent={accent === 'yes'}
          />
        </AnchorSection>
      )
    },
  },

  SpaceOfferings: {
    label: 'Offerings grid',
    fields: {
      eyebrow: { type: 'text', label: 'Eyebrow (optional)' },
      heading: { type: 'text', label: 'Heading' },
      items: offeringArrayField,
    },
    defaultProps: {
      eyebrow: 'What we offer',
      heading: 'Offerings',
      items: [],
    },
    render: ({ eyebrow, heading, items, puck }) => {
      // Central services catalog wins (single source): the offerings come from the Business Info form,
      // falling back to this block's own inline items only when the central catalog is empty.
      const centralOfferings = profileFrom(puck)?.offerings as OfferingItem[] | undefined
      const mergedItems: OfferingItem[] =
        centralOfferings && centralOfferings.length > 0 ? centralOfferings : ((items as OfferingItem[]) ?? [])
      return (
        <AnchorSection anchor="offerings">
          <SpaceOfferingsBlock
            eyebrow={(eyebrow as string) || undefined}
            heading={(heading as string) || undefined}
            items={mergedItems}
            editing={puck?.isEditing}
          />
        </AnchorSection>
      )
    },
  },

  SpaceContact: {
    label: 'Contact + hours',
    fields: {
      eyebrow: { type: 'text', label: 'Eyebrow (optional)' },
      heading: { type: 'text', label: 'Heading' },
      address: { type: 'text', label: 'Address' },
      hours: { type: 'textarea', label: 'Hours' },
      phone: { type: 'text', label: 'Phone' },
      email: { type: 'text', label: 'Email' },
      linkLabel: { type: 'text', label: 'Link label' },
      linkHref: { type: 'text', label: 'Link URL' },
    },
    defaultProps: {
      eyebrow: 'Find us',
      heading: 'Contact',
      address: '',
      hours: '',
      phone: '',
      email: '',
      linkLabel: '',
      linkHref: '',
    },
    render: ({ eyebrow, heading, address, hours, phone, email, linkLabel, linkHref, puck }) => {
      // Central business info wins (single source of truth): address / hours / phone / email / website
      // come from the Business Info form, falling back to this block's inline props only when the
      // central field is empty. So editing the address once updates it on the Contact card everywhere.
      const central = profileFrom(puck)
      return (
        <AnchorSection anchor="contact">
          <SpaceContactBlock
            eyebrow={(eyebrow as string) || undefined}
            heading={(heading as string) || undefined}
            address={mergeField(address as string, central?.address)}
            hours={mergeField(hours as string, central?.hours)}
            phone={mergeField(phone as string, central?.phone)}
            email={mergeField(email as string, central?.email)}
            linkLabel={(linkLabel as string) || undefined}
            linkHref={mergeField(linkHref as string, central?.website)}
            editing={puck?.isEditing}
          />
        </AnchorSection>
      )
    },
  },

  // The email-only sign-up: a name, an email and the visitor's own opt-in, through the same anonymous lead door
  // as the Contact form. The Space is the site's own (`metadata.links.slug`); with none, as in the editor canvas,
  // it draws the dead preview. Neutral on purpose, so any theme's kit can use it.
  SpaceJoinList: {
    label: 'Join the list (email sign-up)',
    fields: {
      eyebrow: { type: 'text', label: 'Eyebrow (optional)' },
      title: { type: 'text', label: 'Heading' },
      body: { type: 'textarea', label: 'Intro' },
      submitLabel: { type: 'text', label: 'Button label' },
      successMessage: { type: 'text', label: 'Thank-you message' },
    },
    defaultProps: {
      eyebrow: 'Stay close',
      title: 'Join the list',
      body: 'Leave your email and we will let you know what is coming up.',
      submitLabel: 'Join the list',
      successMessage: 'You are on the list. Thank you.',
    },
    render: ({ eyebrow, title, body, submitLabel, successMessage, puck }) => {
      const slug = ((puck?.metadata?.links as { slug?: string | null } | undefined)?.slug ?? null) || null
      return (
        <AnchorSection anchor="join" root>
          <div data-el="form"><ContactFormBlock
            slug={slug}
            eyebrow={(eyebrow as string) || undefined}
            title={(title as string) || undefined}
            body={(body as string) || undefined}
            showMessage={false}
            submitLabel={(submitLabel as string) || undefined}
            successMessage={(successMessage as string) || undefined}
          /></div>
        </AnchorSection>
      )
    },
  },

  SpaceTeam: {
    label: 'Team',
    fields: {
      eyebrow: { type: 'text', label: 'Eyebrow (optional)' },
      heading: { type: 'text', label: 'Heading' },
      // Pick real members from the Frequency network; each card links to their profile.
      memberPicks: memberPickerField,
      // Manual entries for people who are not on Frequency (name / role / photo fallback).
      members: teamArrayField,
    },
    defaultProps: {
      eyebrow: 'The people',
      heading: 'Meet the team',
      memberPicks: { ids: [] },
      members: [],
    },
    render: ({ eyebrow, heading, memberPicks, members, puck }) => {
      const ids = ((memberPicks as { ids?: string[] } | undefined)?.ids ?? []).filter(
        (id): id is string => typeof id === 'string',
      )
      const teamPicks = teamPicksFrom(puck)
      const cards = buildTeamCards(ids, (members as TeamMember[]) ?? [], teamPicks)
      return (
        <AnchorSection anchor="team">
          <SpaceTeamBlock
            eyebrow={(eyebrow as string) || undefined}
            heading={(heading as string) || undefined}
            cards={cards}
            editing={puck?.isEditing}
          />
        </AnchorSection>
      )
    },
  },

  SpaceCTA: {
    label: 'Call to action card',
    fields: {
      heading: { type: 'text', label: 'Heading' },
      body: { type: 'textarea', label: 'Body (optional)' },
      ctaLabel: { type: 'text', label: 'Button label' },
      ctaHref: { type: 'text', label: 'Button link' },
      accent: {
        type: 'radio',
        label: 'Accent surface',
        options: [
          { label: 'Yes', value: 'yes' },
          { label: 'No', value: 'no' },
        ],
      },
    },
    defaultProps: {
      heading: 'Ready when you are',
      body: '',
      ctaLabel: 'Get started',
      // Seeds EMPTY, never '#' (ADR-1125): the block draws no button until the operator gives it a
      // real destination, so a dragged-in card can never ship a button that goes nowhere.
      ctaHref: '',
      accent: 'no',
    },
    render: ({ heading, body, ctaLabel, ctaHref, accent }) => (
      <SpaceCTABlock
        heading={(heading as string) || undefined}
        body={(body as string) || undefined}
        ctaLabel={(ctaLabel as string) || undefined}
        ctaHref={(ctaHref as string) || undefined}
        accent={accent === 'yes'}
      />
    ),
  },

  // The PLACEABLE ACTION HOOK: surfaces the Space's primary action (book / join / donate / enroll /
  // tickets, by type) anywhere the operator drops it. Reads the live primary CTA off metadata, so it
  // always links to the reserved /book transactional surface with the right per-type label.
  SpaceAction: {
    label: 'Action button',
    fields: {
      eyebrow: { type: 'text', label: 'Eyebrow (optional)' },
      heading: { type: 'text', label: 'Heading' },
      body: { type: 'textarea', label: 'Body (optional)' },
      ctaLabel: { type: 'text', label: 'Button label (optional, defaults to your action)' },
      accent: {
        type: 'radio',
        label: 'Accent surface',
        options: [
          { label: 'Yes', value: 'yes' },
          { label: 'No', value: 'no' },
        ],
      },
    },
    defaultProps: {
      eyebrow: '',
      heading: 'Ready when you are',
      body: '',
      ctaLabel: '',
      accent: 'yes',
    },
    render: ({ eyebrow, heading, body, ctaLabel, accent, puck }) => {
      const identity = identityFrom(puck)
      // Placeholder in the editor, nothing on the live page: with no identity there is no
      // primary action to link to, and a dead button is worse than no section.
      if (!identity) {
        if (!puck?.isEditing) return <></>
        return (
          <EditorStub
            label="Action"
            hint="Shows your primary action button (book, join, donate) anywhere you place it"
          />
        )
      }
      const cta = identity.primaryCta
      return (
        <SpaceActionBlock
          eyebrow={(eyebrow as string) || undefined}
          heading={(heading as string) || undefined}
          body={(body as string) || undefined}
          ctaLabel={(ctaLabel as string) || cta?.label || 'Get started'}
          href={cta?.href || '#'}
          accent={accent === 'yes'}
        />
      )
    },
  },

  // A website-style large section title: a standalone titling element the operator drops in to break a
  // long page into named chapters (distinct from the small in-card CardTitle).
  SpaceSectionTitle: {
    label: 'Section title',
    fields: {
      eyebrow: { type: 'text', label: 'Eyebrow (optional)' },
      heading: { type: 'text', label: 'Heading' },
      subheading: { type: 'textarea', label: 'Subheading (optional)' },
      align: {
        type: 'radio',
        label: 'Alignment',
        options: [
          { label: 'Left', value: 'left' },
          { label: 'Center', value: 'center' },
        ],
      },
    },
    defaultProps: {
      eyebrow: '',
      heading: 'A section title',
      subheading: '',
      align: 'left',
    },
    render: ({ eyebrow, heading, subheading, align, puck }) => (
      <SpaceSectionTitleBlock
        eyebrow={(eyebrow as string) || undefined}
        heading={(heading as string) || undefined}
        subheading={(subheading as string) || undefined}
        align={align as string}
        editing={puck?.isEditing}
      />
    ),
  },

  // A website-style callout / banner: a bold, filled accent band with a heading, a lead, and one
  // optional button. A prominent conversion moment, louder than the quiet SpaceCTA card.
  SpaceCallout: {
    label: 'Callout banner',
    fields: {
      eyebrow: { type: 'text', label: 'Eyebrow (optional)' },
      heading: { type: 'text', label: 'Heading' },
      body: { type: 'textarea', label: 'Body (optional)' },
      ctaLabel: { type: 'text', label: 'Button label (optional)' },
      ctaHref: { type: 'text', label: 'Button link (optional)' },
      align: {
        type: 'radio',
        label: 'Alignment',
        options: [
          { label: 'Left', value: 'left' },
          { label: 'Center', value: 'center' },
        ],
      },
    },
    defaultProps: {
      eyebrow: '',
      heading: 'Ready to begin?',
      body: '',
      ctaLabel: 'Get started',
      // Seeds EMPTY, never '#' (ADR-1125). Same rule as SpaceCTA above.
      ctaHref: '',
      align: 'center',
    },
    render: ({ eyebrow, heading, body, ctaLabel, ctaHref, align, puck }) => (
      <SpaceCalloutBlock
        eyebrow={(eyebrow as string) || undefined}
        heading={(heading as string) || undefined}
        body={(body as string) || undefined}
        ctaLabel={(ctaLabel as string) || undefined}
        ctaHref={(ctaHref as string) || undefined}
        align={align as string}
        editing={puck?.isEditing}
      />
    ),
  },

  // A business-presence strip: operator-authored social/business links with an optional star rating and
  // review count, laid out like a LinkedIn / Facebook / Yelp business header.
  SpaceBusiness: {
    label: 'Business presence',
    fields: {
      eyebrow: { type: 'text', label: 'Eyebrow (optional)' },
      heading: { type: 'text', label: 'Heading (optional)' },
      rating: { type: 'text', label: 'Rating (optional, e.g. 4.8)' },
      ratingCount: { type: 'text', label: 'Rating count (optional, e.g. 126 reviews)' },
      links: businessLinkArrayField,
    },
    defaultProps: {
      eyebrow: 'Online',
      heading: 'Find us online',
      rating: '',
      ratingCount: '',
      links: [],
    },
    render: ({ eyebrow, heading, rating, ratingCount, links, puck }) => {
      // Central business presence wins (single source): the rating + the social links come from the
      // Business Info form, falling back to this block's own inline props only when central is empty.
      const central = profileFrom(puck)
      const centralSocials = central?.socials as SpaceSocialLink[] | undefined
      const mergedLinks: BusinessLink[] =
        centralSocials && centralSocials.length > 0 ? centralSocials : ((links as BusinessLink[]) ?? [])
      return (
        <SpaceBusinessBlock
          eyebrow={(eyebrow as string) || undefined}
          heading={(heading as string) || undefined}
          rating={mergeField(rating as string, central?.rating)}
          ratingCount={mergeField(ratingCount as string, central?.ratingCount)}
          links={mergedLinks}
          editing={puck?.isEditing}
        />
      )
    },
  },
}
