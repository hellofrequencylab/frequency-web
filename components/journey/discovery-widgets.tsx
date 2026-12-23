import { Fragment, type ReactNode } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { keepInTouchQuestion } from '@/lib/crm/keep-in-touch-copy'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Gem,
  Trophy,
  Users,
  Target,
  BookOpen,
  Clock,
  CalendarDays,
  Award,
  Layers,
  ChevronDown,
  Lock,
  Sparkles,
  UsersRound,
  Repeat,
} from 'lucide-react'
import type { JourneyPlanItem, JourneyPlan } from '@/lib/journey-plans'
import { enabledWidgets } from '@/lib/journey-page-config'
import { avatarSrc, avatarFocusStyle } from '@/lib/images/avatar-focus'
import { planPillarMap } from '@/lib/journey-plans'
import { accentColor, accentTint } from '@/lib/studio/accents'
import { SectionHeader } from '@/components/ui/section-header'
import { EmptyState } from '@/components/ui/empty-state'
import { SidebarCard } from '@/components/ui/sidebar-card'
import { buttonClasses } from '@/components/ui/button'
import type { Pillar } from '@/lib/pillars'
import { buildJourneyTree, stepTitle, type BlockRow, type Phase } from '@/lib/journeys/tree'
import { readJourneyFaq, type JourneyFaqItem } from '@/lib/journeys/faq'
import { ProgressTrack } from '@/components/ui/progress-track'
import { MONTHLY_DRIP_DAYS } from '@/lib/journeys/schedule'

// Discovery-mode content blocks (docs/JOURNEYS.md §10) — the visitor / not-enrolled face.
// Each is a small Server Component the page composes. Token colors only; no hand-rolled
// headers (SectionHeader / EmptyState / SidebarCard from the kit). Voice is v2 (Run / Phase
// / enroll, never "adopt" / "daily loop" / "season"); no em dashes (docs/CONTENT-VOICE.md).

// ── Shared derivation ─────────────────────────────────────────────────────────
// One read of the Phase → Module → Lesson tree feeds the header chips, the path
// accordion, and the rail "what's included" list, so the facts never drift.

/** Turn raw plan items into the tree-shaped blocks (a practice item falls back to its
 *  linked practice's title). Shared by every block that needs the curriculum shape. */
export function itemsToBlocks(items: JourneyPlanItem[]): BlockRow[] {
  return items.map((i) => ({
    id: i.id,
    parent_id: i.parent_id ?? null,
    block_type: i.block_type ?? 'practice',
    sort_order: i.sort_order ?? 0,
    title: stepTitle(i.title, i.practice),
    required: i.required ?? true,
    est_minutes: i.est_minutes ?? null,
    practice_id: i.practice_id || null,
  }))
}

export interface JourneyFacts {
  phaseCount: number
  lessonCount: number
  /** Sum of lesson est minutes, or null when nothing has an estimate. */
  totalMinutes: number | null
  phases: Phase[]
  /** est minutes per phase (null when none of its lessons are estimated). */
  phaseMinutes: Map<string, number | null>
  lessonsPerPhase: Map<string, number>
}

/** Derive the at-a-glance facts (phases · lessons · time) from the plan's items. */
export function journeyFacts(items: JourneyPlanItem[]): JourneyFacts {
  const tree = buildJourneyTree(itemsToBlocks(items), [])
  const lessonsPerPhase = new Map<string, number>()
  const phaseMinutes = new Map<string, number | null>()
  let lessonCount = 0
  let totalMinutes = 0
  let anyMinutes = false
  for (const p of tree.phases) {
    const lessons = p.modules.flatMap((m) => m.lessons)
    lessonsPerPhase.set(p.id, lessons.length)
    lessonCount += lessons.length
    let pm = 0
    let pAny = false
    for (const l of lessons) {
      if (l.estMinutes && l.estMinutes > 0) {
        pm += l.estMinutes
        totalMinutes += l.estMinutes
        pAny = true
        anyMinutes = true
      }
    }
    phaseMinutes.set(p.id, pAny ? pm : null)
  }
  return {
    phaseCount: tree.phases.length,
    lessonCount,
    totalMinutes: anyMinutes ? totalMinutes : null,
    phases: tree.phases,
    phaseMinutes,
    lessonsPerPhase,
  }
}

/** "~45 min" / "~1h 20m" — a soft time read, or null when nothing is estimated. */
export function formatMinutes(min: number | null): string | null {
  if (!min || min <= 0) return null
  if (min < 60) return `~${min} min`
  const h = Math.floor(min / 60)
  const m = min % 60
  return m === 0 ? `~${h}h` : `~${h}h ${m}m`
}

/** The cadence read for a Run ("1 phase / week" from drip_interval_days). */
export function cadenceLabel(dripIntervalDays: number): string {
  const d = dripIntervalDays || 7
  if (d === 7) return '1 phase / week'
  if (d === 1) return '1 phase / day'
  if (d === 14) return '1 phase / 2 weeks'
  if (d === MONTHLY_DRIP_DAYS) return '1 phase / month'
  return `1 phase / ${d} days`
}

/** When a phase opens, in the SAME unit its cadence is counted in.
 *
 *  🔴 This used to be a hardcoded `Week ${i + 1}`, printed directly under a chip that could read
 *  "1 phase / day" or "1 phase / 2 weeks". A daily Journey labelled its second phase "Week 2" and
 *  a fortnightly one labelled its fourth "Week 4" when that phase opens in week seven. The label
 *  is derived from the same `drip_interval_days` the chip reads, so the two can no longer disagree.
 */
export function phaseOpenLabel(index: number, dripIntervalDays: number): string {
  const d = dripIntervalDays || 7
  if (d === 1) return `Day ${index + 1}`
  if (d === 7) return `Week ${index + 1}`
  if (d === MONTHLY_DRIP_DAYS) return `Month ${index + 1}`
  if (d % 7 === 0) return `Week ${(index * d) / 7 + 1}`
  return `Day ${index * d + 1}`
}

// ── Header chips ──────────────────────────────────────────────────────────────

/** A quiet, tokenized stat chip — structural context, NOT a game tile (the gamified-
 *  stat law: only the gems reward MAY read as a reward; everything else is calm). */
export function StatChip({
  icon: Icon,
  children,
  tone = 'quiet',
}: {
  icon: React.ComponentType<{ className?: string }>
  children: React.ReactNode
  tone?: 'quiet' | 'reward'
}) {
  const cls =
    tone === 'reward'
      ? 'bg-signal-bg/60 text-signal-strong'
      : 'bg-surface-elevated text-muted'
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-pill px-2.5 py-1 text-2xs font-medium ${cls}`}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden /> {children}
    </span>
  )
}

/** The header stat-chip row: the structural facts of the Journey at a glance. */
export function JourneyStatChips({
  facts,
  plan,
  enrolledCount,
}: {
  facts: JourneyFacts
  plan: JourneyPlan
  enrolledCount: number
}) {
  const time = formatMinutes(facts.totalMinutes)
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <StatChip icon={Layers}>
        {facts.phaseCount} {facts.phaseCount === 1 ? 'phase' : 'phases'}
      </StatChip>
      <StatChip icon={BookOpen}>
        {facts.lessonCount} {facts.lessonCount === 1 ? 'lesson' : 'lessons'}
      </StatChip>
      {time && <StatChip icon={Clock}>{time}</StatChip>}
      <StatChip icon={CalendarDays}>{cadenceLabel(plan.drip_interval_days)}</StatChip>
      {plan.ongoing && <StatChip icon={Repeat}>Repeats each year</StatChip>}
      <StatChip icon={Gem} tone="reward">
        {plan.completion_gems} Gems
      </StatChip>
      {plan.certificate_enabled && <StatChip icon={Award}>Certificate</StatChip>}
      {enrolledCount > 0 && (
        <StatChip icon={Users}>{enrolledCount.toLocaleString()} enrolled</StatChip>
      )}
    </span>
  )
}

// ── Main-column content blocks ──────────────────────────────────────────────────

/** The Story — the intro markdown ("why this journey"). */
export function StoryBlock({ intro }: { intro: string | null }) {
  if (!intro) return null
  return (
    <section>
      <SectionHeader title="The story" />
      <div className="whitespace-pre-wrap rounded-card border border-border bg-surface p-5 text-body-sm leading-relaxed text-text">
        {intro}
      </div>
    </section>
  )
}

/** What you'll learn — the authored outcomes list. Empty means the block stays off. */
export function OutcomesBlock({ outcomes }: { outcomes: readonly string[] }) {
  if (outcomes.length === 0) return null
  return (
    <section>
      <SectionHeader title="What you'll learn" />
      <ul className="space-y-2 rounded-card border border-border bg-surface p-5">
        {outcomes.map((line, i) => (
          <li key={`${i}:${line}`} className="flex items-start gap-2 text-body-sm leading-relaxed text-text">
            <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-pill bg-border-strong" aria-hidden />
            <span>{line}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** The Path — expandable accordion Phases, each header showing the lesson count, est
 *  time, and a cadence note. Free-preview markers appear on the first phase. */
export function PathBlock({
  items,
  accent,
  facts,
  dripIntervalDays = 7,
}: {
  items: JourneyPlanItem[]
  pillarsById?: Map<string, Pillar>
  accent: string | null
  /** Pre-derived facts (the page computes once); falls back to deriving from items. */
  facts?: JourneyFacts
  /** The plan's drip cadence, so a phase's opening label is counted in the unit the cadence chip
   *  above it uses. Defaults to weekly, which is what the hardcoded label assumed. */
  dripIntervalDays?: number
}) {
  const f = facts ?? journeyFacts(items)
  const total = f.lessonCount

  // ONE card, one row per phase, on a single timeline (the old shape was a separate card per phase,
  // which on a twelve-week Journey was twelve stacked boxes and most of the page). The first few
  // rows show; the rest fold behind one "Show all" so the path reads as a shape, not a wall. Each
  // row still opens to its lesson titles: the curriculum is the pitch.
  const VISIBLE = 4
  const row = (p: (typeof f.phases)[number], i: number) => {
    const n = f.lessonsPerPhase.get(p.id) ?? 0
    const time = formatMinutes(f.phaseMinutes.get(p.id) ?? null)
    const opens = i === 0 ? 'Opens at start' : `Opens ${phaseOpenLabel(i, dripIntervalDays).toLowerCase()}`
    const lessons = p.modules.flatMap((m) => m.lessons)
    return (
      <li key={p.id} className="relative">
        <details className="group">
          <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-elevated/60 [&::-webkit-details-marker]:hidden">
            <span
              className="relative z-10 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-pill text-meta font-bold tabular-nums ring-4 ring-surface"
              // data-driven: member-chosen Journey accent colour
              style={{ backgroundColor: accentTint(accent, 16), color: accentColor(accent) }}
            >
              {i + 1}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-body-sm font-semibold text-text">{p.title || `Phase ${i + 1}`}</span>
              <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-meta text-muted">
                <span>
                  {n} {n === 1 ? 'lesson' : 'lessons'}
                </span>
                {time && (
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3" aria-hidden /> {time}
                  </span>
                )}
                <span className="inline-flex items-center gap-1">
                  {i === 0 ? <Sparkles className="h-3 w-3" aria-hidden /> : <Lock className="h-3 w-3" aria-hidden />}
                  {opens}
                </span>
              </span>
            </span>
            <ChevronDown
              className="h-4 w-4 shrink-0 text-subtle transition-transform group-open:rotate-180 motion-reduce:transition-none"
              aria-hidden
            />
          </summary>
          <ul className="space-y-1 pb-3 pl-[3.75rem] pr-4">
            {lessons.map((l) => (
              <li key={l.id} className="flex items-center gap-2 text-body-sm">
                <span className="h-1.5 w-1.5 shrink-0 rounded-pill bg-border-strong" />
                <span className="min-w-0 truncate text-text">{l.title}</span>
                {l.estMinutes ? <span className="ml-auto shrink-0 text-meta tabular-nums text-muted">{l.estMinutes} min</span> : null}
              </li>
            ))}
          </ul>
        </details>
      </li>
    )
  }
  const head = f.phases.slice(0, VISIBLE)
  const rest = f.phases.slice(VISIBLE)

  return (
    <section>
      <SectionHeader title="The path" count={f.phaseCount} />
      {total === 0 ? (
        <EmptyState icon={Target} title="No path yet" description="This Journey hasn't mapped its phases." />
      ) : (
        <div className="overflow-hidden rounded-card border border-border bg-surface lift-1">
          {/* The timeline's spine runs behind the numbered nodes. */}
          <ol className="relative divide-y divide-border before:absolute before:bottom-6 before:left-8 before:top-6 before:w-px before:bg-border">
            {head.map((p, i) => row(p, i))}
          </ol>
          {rest.length > 0 && (
            <details className="group/more border-t border-border">
              <summary className="flex cursor-pointer list-none items-center justify-center gap-1.5 px-4 py-3 text-body-sm font-semibold text-primary-strong transition-colors hover:bg-surface-elevated/60 [&::-webkit-details-marker]:hidden">
                <span className="group-open/more:hidden">Show all {f.phaseCount} {f.phaseCount === 1 ? 'phase' : 'phases'}</span>
                <span className="hidden group-open/more:inline">Show fewer</span>
                <ChevronDown className="h-4 w-4 transition-transform group-open/more:rotate-180 motion-reduce:transition-none" aria-hidden />
              </summary>
              <ol className="relative divide-y divide-border border-t border-border before:absolute before:bottom-6 before:left-8 before:top-0 before:w-px before:bg-border">
                {rest.map((p, i) => row(p, i + VISIBLE))}
              </ol>
            </details>
          )}
        </div>
      )}
    </section>
  )
}

/** Descriptive assigned categories on this path, not personal participation or balance. */
export function PillarBalanceBlock({
  items,
  pillars,
}: {
  items: JourneyPlanItem[]
  pillars: Pillar[]
}) {
  const coverage = new Map(planPillarMap(items).map((s) => [s.domainId, s.count]))
  return (
    <section>
      <SectionHeader title="Path categories" />
      <p className="mb-2 text-meta text-muted">Counts show path items tagged with each primary category, not your practice activity or wellbeing.</p>
      <div className="flex flex-wrap gap-1.5">
        {pillars.map((pl) => {
          const n = coverage.get(pl.id) ?? 0
          return (
            <span
              key={pl.slug}
              className={`inline-flex items-center gap-1 rounded-pill px-2.5 py-1 text-meta font-medium ${
                n > 0 ? 'bg-primary-bg text-primary-strong' : 'bg-surface-elevated text-subtle'
              }`}
            >
              {pl.name} {n > 0 ? n : ''}
            </span>
          )
        })}
      </div>
    </section>
  )
}

/**
 * The author-toggled discovery blocks, in stored order (LIVE-397 / ADR-1462).
 * Story, path, and pillar balance are the only page_config widgets a visitor
 * face still renders. Enrolled count and completion Gems stay header chips.
 * `afterStory` is the sales sandwich (outcomes) that is not itself a widget.
 */
export function DiscoveryBlocks({
  plan,
  items,
  pillars,
  facts,
  accent,
  afterStory,
}: {
  plan: JourneyPlan
  items: JourneyPlanItem[]
  pillars: Pillar[]
  facts: JourneyFacts
  accent: string | null
  afterStory?: ReactNode
}) {
  const widgets = enabledWidgets(plan.page_config, 'discovery')
  const storyOn = widgets.some((w) => w.id === 'story')
  return (
    <>
      {!storyOn ? afterStory : null}
      {widgets.map((w) => {
        switch (w.id) {
          case 'story':
            return (
              <Fragment key={w.id}>
                <StoryBlock intro={plan.intro} />
                {afterStory}
              </Fragment>
            )
          case 'path':
            return (
              <div key={w.id} id="the-path" className="scroll-mt-6">
                <PathBlock
                  items={items}
                  accent={accent}
                  facts={facts}
                  dripIntervalDays={plan.drip_interval_days}
                />
              </div>
            )
          case 'pillar-balance':
            return <PillarBalanceBlock key={w.id} items={items} pillars={pillars} />
          default:
            return null
        }
      })}
    </>
  )
}

/** The primary Pillar of a plan (the Pillar carrying the most steps) — for the header
 *  badge. Null when the path covers no Pillar. */
export function primaryPillar(items: JourneyPlanItem[], pillarsById: Map<string, Pillar>): Pillar | null {
  const slices = planPillarMap(items).filter((s) => s.domainId)
  if (slices.length === 0) return null
  const top = slices.reduce((a, b) => (b.count > a.count ? b : a))
  return (top.domainId && pillarsById.get(top.domainId)) || null
}

/** Instructor authority — the author, expanded. Cross-links to their profile. */
/** Who leads a Journey (owner 2026-11-17): its guides (people), else its host Space, else its author.
 *  The caller resolves the order; this draws one card per entry under "Your guide" / "Your guides". */
export function InstructorBlock({
  author = null,
  leads,
}: {
  author?: { handle: string; displayName: string; avatarUrl: string | null } | null
  leads?: Array<{ href: string; name: string; avatarUrl: string | null; sub: string }>
}) {
  const entries =
    leads && leads.length > 0
      ? leads
      : author
        ? [{ href: `/people/${author.handle}`, name: author.displayName, avatarUrl: author.avatarUrl, sub: 'Built this Journey. See their profile.' }]
        : []
  if (entries.length === 0) return null
  return (
    <section>
      <SectionHeader title={entries.length > 1 ? 'Your guides' : 'Your guide'} />
      <div className="grid gap-3">
        {entries.map((g) => (
          <Link
            key={g.href}
            href={g.href}
            className="flex items-center gap-3 rounded-card border border-border bg-surface p-4 lift-1 transition-colors hover:border-border-strong"
          >
            {g.avatarUrl ? (
              <Image src={avatarSrc(g.avatarUrl)} alt="" width={48} height={48} className="h-12 w-12 shrink-0 rounded-pill object-cover" style={avatarFocusStyle(g.avatarUrl)} />
            ) : (
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-pill bg-surface-elevated text-body-sm font-bold text-muted">
                {g.name.slice(0, 1).toUpperCase()}
              </span>
            )}
            <span className="min-w-0">
              <span className="block truncate text-body-sm font-semibold text-text">{g.name}</span>
              <span className="block text-meta text-muted">{g.sub}</span>
            </span>
          </Link>
        ))}
      </div>
    </section>
  )
}

/** The generic questions every Journey used to show (LIVE-394), now the FALLBACK: derived only from
 *  the drip and the certificate flag, so they are true of every Journey and specific to none. Kept
 *  whole so a host who has written nothing loses nothing. */
export function genericJourneyFaq(
  plan: Pick<JourneyPlan, 'drip_interval_days' | 'certificate_enabled'>,
): JourneyFaqItem[] {
  return [
    {
      q: 'How does the cadence work?',
      a: `Phases open one at a time, ${cadenceLabel(plan.drip_interval_days).replace('1 phase / ', 'about one a ')}. Once a phase opens it stays open, so you can go at your own pace.`,
    },
    {
      q: 'Solo or with my Circle?',
      a: 'Both work. Start it solo and the phases drip from your own start date, or run it with your Circle as a Run so you move through it together.',
    },
    {
      q: 'What is a Run?',
      a: 'A Run is a Circle going through this Journey together, with a shared start date and a group trophy at the finish.',
    },
    ...(plan.certificate_enabled
      ? [{ q: 'Do I earn a certificate?', a: 'Yes. Finish every phase and you get a printable certificate to keep and share, plus the completion Gems.' }]
      : []),
  ]
}

/** FAQ accordion. The host's own questions when they wrote any (LIVE-394, story.settings.faq on
 *  page_config), otherwise the generic set. The first authored pair replaces the generic set WHOLE
 *  rather than appending to it: a host who took the trouble to write their questions should not
 *  find the platform's four ahead of them. */
export function JourneyFaq({
  plan,
}: {
  plan: Pick<JourneyPlan, 'drip_interval_days' | 'certificate_enabled' | 'page_config'>
}) {
  const authored = readJourneyFaq(plan.page_config)
  const faqs: JourneyFaqItem[] = authored.length > 0 ? authored : genericJourneyFaq(plan)
  return (
    <section>
      <SectionHeader title="Questions" />
      <div className="space-y-2">
        {faqs.map((f) => (
          <details
            key={f.q}
            className="group overflow-hidden rounded-card border border-border bg-surface lift-1"
          >
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4 [&::-webkit-details-marker]:hidden">
              <span className="text-body-sm font-semibold text-text">{f.q}</span>
              <ChevronDown
                className="h-4 w-4 shrink-0 text-subtle transition-transform group-open:rotate-180 motion-reduce:transition-none"
                aria-hidden
              />
            </summary>
            <p className="border-t border-border px-4 pb-4 pt-3 text-body-sm leading-relaxed text-muted">
              {f.a}
            </p>
          </details>
        ))}
      </div>
    </section>
  )
}

// ── The enroll CTA ──────────────────────────────────────────────────────────────

/** The primary action shown to a visitor / not-enrolled member. Author edits, an
 *  enrolled member continues, everyone else starts. FormData posts the editor-owned
 *  actions. Voice is v2 ("Start it solo or run it with your Circle"). */
export function EnrollCta({
  planId,
  slug,
  enrolled,
  canStart,
  isAuthor,
  enrollAction,
  forkAction,
  layout = 'block',
  offer,
  buyControl,
  tierGate,
  keepInTouch,
}: {
  planId: string
  slug: string
  enrolled: boolean
  canStart: boolean
  isAuthor: boolean
  enrollAction: (formData: FormData) => void | Promise<void>
  /** Absent: the Journey cannot be remixed (a house program, lib/courses/tracks.ts isHouseProgram). */
  forkAction?: (formData: FormData) => void | Promise<void>
  /** 'block' = full-width stacked (rail / repeat); 'inline' = compact row (header). */
  layout?: 'block' | 'inline'
  /** Set when this Journey is sold (ADR-1397): the price, the product page, and the seat line when
   *  there is one. Absent = free, and the control is exactly what it always was. */
  offer?: { productId: string; priceLabel: string; seatLine: string | null; soldOut: boolean } | null
  /**
   * THE TILL, HANDED IN BY THE PAGE (ADR-1400).
   *
   * An ABSENT SLOT, never a fork: a surface that passes nothing links to the Journey till
   * (`/journeys/<slug>`). The public marketing route cannot mount Stripe on a cached page, so it
   * sends a signed-out buyer to sign-in instead of rendering this control. The member page passes a
   * real `BuyButton`, so the card fields open under the button the member pressed.
   * `BuyButton`, so the card fields open under the button the member pressed.
   *
   * 🔴 WHY THE PAGE OWNS IT AND NOT THIS COMPONENT. `BuyButton` lives under `app/(main)/`, and this
   * module is imported by `app/discover/` too. Importing it here would drag a member-route client
   * island into a public marketing route's module graph to serve a branch that route never takes.
   * The slot keeps this component entity-blind and route-blind, the way EventDetailTemplate's slots
   * keep it surface-blind.
   */
  buyControl?: React.ReactNode
  /** LIVE-411: this Journey is for one Space membership. Hide the till until they join. */
  tierGate?: { reason: string; href: string | null } | null
  /** LIVE-2590: the Space's name when this free Journey should ask "Let this Space keep in touch?".
   *  Absent = no question. The box starts unticked: a yes is only ever the person's own. */
  keepInTouch?: string | null
}) {
  const full = layout === 'block' ? 'w-full' : ''

  // The author who is not enrolled: edit, not enroll. An enrolled author (or anyone already in)
  // gets Continue below, so opening the sales page never hides the course.
  if (isAuthor && !enrolled) {
    return (
      <Link href={`/journeys/${slug}/edit`} className={buttonClasses('primary', 'md', full)}>
        Edit Journey
      </Link>
    )
  }

  // ── A PAID JOURNEY IS BOUGHT WHERE IT IS PITCHED (ADR-1400, amending ADR-1397) ────────────────
  // ADR-1397 sent the buyer to `/market/<id>` and kept this page as the pitch alone. That was right
  // about not building a SECOND checkout and wrong about where the first one belongs: it put a page
  // navigation between the buyer and the card fields, on the page that does the persuading, and
  // ADR-1398 then made the Journey slug the canonical URL -- so the page search consolidates on was
  // the one page that could not take money.
  //
  // There is still exactly ONE checkout. `buyControl` is the SAME `BuyButton` and the SAME
  // `createCommerceCheckout` the product page uses; only the place it is mounted moved. A surface
  // that hands in nothing still links out, unchanged.
  //
  // The seat line and the sold-out state are DERIVED upstream from real enrolments against the
  // author's real cap. Nothing here can be told a number by a host.
  if (tierGate && !enrolled && !isAuthor) {
    const join = tierGate.href ? (
      <Link href={tierGate.href} className={buttonClasses('primary', 'md', full)}>
        Join the membership
      </Link>
    ) : null
    const reason = <p className="text-meta text-muted">{tierGate.reason}</p>
    if (layout === 'inline') {
      return (
        <span className="flex flex-wrap items-center gap-2">
          {join}
          {reason}
        </span>
      )
    }
    return (
      <div className="space-y-2">
        {reason}
        {join}
      </div>
    )
  }

  const paidPrimary =
    offer && !enrolled ? (
      offer.soldOut ? (
        <span className={buttonClasses('secondary', 'md', `${full} pointer-events-none opacity-70`)}>
          Full
        </span>
      ) : (
        buyControl ?? (
          <Link href={`/journeys/${slug}`} className={buttonClasses('primary', 'md', full)}>
            Get access · {offer.priceLabel}
          </Link>
        )
      )
    ) : null

  const primary = enrolled ? (
    <Link href={`/journeys/${slug}/learn`} className={buttonClasses('primary', 'md', full)}>
      <Trophy className="h-4 w-4" /> Continue
    </Link>
  ) : (
    paidPrimary ?? (
      <form action={enrollAction} className={full}>
        <input type="hidden" name="planId" value={planId} />
        <input type="hidden" name="slug" value={slug} />
        <button type="submit" disabled={!canStart} className={buttonClasses('primary', 'md', full)}>
          Start Journey
        </button>
        {keepInTouch ? (
          <Checkbox name="keepInTouch" value="yes" label={keepInTouchQuestion(keepInTouch)} wrapperClassName="mt-2" />
        ) : null}
      </form>
    )
  )

  const remix = forkAction ? (
    <form action={forkAction} className={full}>
      <input type="hidden" name="planId" value={planId} />
      <button type="submit" className={buttonClasses('secondary', 'md', full)}>
        Remix
      </button>
    </form>
  ) : null

  // Seats, said only when there are few (lib/journeys/paid.ts seatLine). An early "2 of 12 taken"
  // reads as nobody wants this, so the line stays quiet until it is genuinely useful.
  const seats =
    offer?.seatLine && !enrolled ? (
      <p className="text-meta text-muted">{offer.seatLine}</p>
    ) : null

  if (layout === 'inline') {
    return (
      <span className="flex flex-wrap items-center gap-2">
        {primary}
        {remix}
        {seats}
      </span>
    )
  }

  return (
    <div className="space-y-2">
      {primary}
      {remix}
      {seats}
    </div>
  )
}

/** The sticky "At a glance" / enroll card for the interior right rail. Pass `cta` to
 *  override the action block (the public discover mirror swaps in a "Create a free
 *  account" link); otherwise it renders the in-app EnrollCta. */
export function AtAGlanceCard({
  plan,
  slug,
  facts,
  enrolled,
  canStart,
  isAuthor,
  progress,
  enrollAction,
  forkAction,
  cta,
  offer,
  buyControl,
  tierGate,
  keepInTouch,
}: {
  plan: JourneyPlan
  slug: string
  facts: JourneyFacts
  enrolled: boolean
  canStart: boolean
  isAuthor: boolean
  /** A never-empty "Phase X of N" progress cue (reuses v2 progress when present). */
  progress: { phasesComplete: number; phasesTotal: number } | null
  enrollAction?: (formData: FormData) => void | Promise<void>
  /** Absent: this Journey is not open to remix (lib/journeys/remix-policy.ts). The enrol control still shows. */
  forkAction?: (formData: FormData) => void | Promise<void>
  /** Replace the in-app enroll CTA (e.g. a public "Create a free account" link). */
  cta?: React.ReactNode
  /**
   * 🔴 THE SELLABLE FACE, FORWARDED. This card used to take no `offer` at all and build its
   * `EnrollCta` without one, so on a PRICED Journey the sticky rail -- the page's highest-value
   * real estate -- rendered the free door's "Start Journey" submit while the hero beside it read
   * "Get access - $444". `checkFreeEnrol` correctly refuses that POST, and returns nothing the
   * member can see, so the button simply read as broken. A card that shows the enrol control must
   * know what enrolling costs.
   */
  offer?: { productId: string; priceLabel: string; seatLine: string | null; soldOut: boolean } | null
  /** The till, forwarded to the rail's EnrollCta. See the prop's note on EnrollCta. */
  buyControl?: React.ReactNode
  tierGate?: { reason: string; href: string | null } | null
  /** LIVE-2590: forwarded to the rail's EnrollCta. See the prop's note there. */
  keepInTouch?: string | null
}) {
  const time = formatMinutes(facts.totalMinutes)
  const phasesTotal = progress?.phasesTotal || facts.phaseCount
  const phaseAt = progress ? Math.min(progress.phasesComplete + 1, Math.max(phasesTotal, 1)) : 1

  const included: { icon: React.ComponentType<{ className?: string }>; text: string }[] = [
    { icon: Layers, text: `${facts.phaseCount} ${facts.phaseCount === 1 ? 'phase' : 'phases'} · ${facts.lessonCount} ${facts.lessonCount === 1 ? 'lesson' : 'lessons'}` },
    ...(time ? [{ icon: Clock, text: time }] : []),
    { icon: CalendarDays, text: cadenceLabel(plan.drip_interval_days) },
    ...(plan.ongoing ? [{ icon: Repeat, text: 'Repeats each year, join any month' }] : []),
    { icon: Gem, text: `${plan.completion_gems} Gems on completion` },
    ...(plan.certificate_enabled ? [{ icon: Award, text: 'Printable certificate' }] : []),
    { icon: UsersRound, text: 'Run with your Circle or solo' },
  ]

  return (
    <SidebarCard title="At a glance">
      <div className="space-y-4 p-4">
        {cta ?? (
          enrollAction ? (
            <EnrollCta
              planId={plan.id}
              slug={slug}
              enrolled={enrolled}
              canStart={canStart}
              isAuthor={isAuthor}
              enrollAction={enrollAction}
              forkAction={forkAction}
              offer={offer}
              buyControl={buyControl}
              tierGate={tierGate}
              keepInTouch={keepInTouch}
            />
          ) : null
        )}

        <dl className="space-y-2 border-t border-border pt-4">
          {included.map((row) => (
            <div key={row.text} className="flex items-center gap-2 text-meta text-muted">
              <row.icon className="h-3.5 w-3.5 shrink-0 text-subtle" aria-hidden />
              <span className="min-w-0">{row.text}</span>
            </div>
          ))}
        </dl>

        {phasesTotal > 0 && (
          <div className="border-t border-border pt-4">
            <p className="text-2xs font-medium text-muted">
              {progress && progress.phasesComplete > 0
                ? `Phase ${phaseAt} of ${phasesTotal}`
                : `Phase 1 of ${phasesTotal}`}
            </p>
            <ProgressTrack
              value={progress?.phasesComplete ?? 0}
              max={Math.max(phasesTotal, 1)}
              label={`Phase ${phaseAt} of ${phasesTotal}`}
              animate
              className="mt-1.5"
            />
          </div>
        )}

        <p className="border-t border-border pt-4 text-2xs leading-relaxed text-muted">
          Run it with your Circle, or solo at your own pace.
        </p>
      </div>
    </SidebarCard>
  )
}
