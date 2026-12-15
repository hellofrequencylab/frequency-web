// GOALS, THE RULES (LIVE-3741): the six year-one outcomes as numbers, pure and tested.
//
// The outcomes are written on /build/governance/coo ("03 First-year outcomes"). This file turns them into
// six goals with a current value, a target, a percent and a pace, and holds every rule:
//
//   Targets          The numbers on that page are the code defaults below. A Site Admin can override the
//                    four numeric ones; only an override that differs from the default is stored, so a
//                    changed default in code is never shadowed by a stale stored copy.
//   Live goals       Paid Founding Members, outside hosts with weekly RSVPs and monthly recurring revenue
//                    are handed in by the loader (lib/ops/goals.ts). A value of null means the source did
//                    not answer: the goal then has no current value, no percent and no status. It is never
//                    shown as zero.
//   Grant            Read from the grants pipeline (/admin/grants, LIVE-3745): the loader hands in a
//                    pipeline source and that number is the goal (see `grantPipeline`). With no source
//                    it falls back to the amount entered by hand. The goal is done only when the amount is
//                    met AND the Foundation is live under a fiscal sponsor, which is still set by hand.
//   Council, rhythm  A hand-set status: not started, in progress, done.
//   Pace             Year one starts on a stored date. Unset (the COO seat is open) means no pace at all.
//                    Once it is running, "needed by now" is a straight line from zero on day one to the
//                    target on the last day, and a goal is on pace when it is at or above that line.
//
// Client-safe: no server imports, so the edit form can share the types and the limits.

import { z } from '@/lib/validation'

export const GOALS_HREF = '/admin/goals'
/** The one platform_settings key that holds everything entered by hand on the page. */
export const GOALS_SETTINGS_KEY = 'ops_goals'

type GoalKey = 'founding_members' | 'weekly_hosts' | 'mrr' | 'grant' | 'council' | 'rhythm'
type GoalUnit = 'count' | 'cents' | 'status'
export type GoalStatus = 'not_started' | 'in_progress' | 'done' | 'behind' | 'on_pace'
export type ManualStatus = 'not_started' | 'in_progress' | 'done'
/** The goals whose target is a number an owner may change. */
type TargetKey = 'founding_members' | 'weekly_hosts' | 'mrr' | 'grant'

const TARGET_KEYS: readonly TargetKey[] = ['founding_members', 'weekly_hosts', 'mrr', 'grant']

/** The targets as written on the COO page. Counts are whole numbers; money is in cents. */
export const DEFAULT_TARGETS: Readonly<Record<TargetKey, number>> = {
  founding_members: 40,
  weekly_hosts: 20,
  mrr: 2_000_000,
  grant: 2_500_000,
}

interface GoalDef {
  key: GoalKey
  label: string
  unit: GoalUnit
  /** The line from the COO page: what hitting this goal proves. */
  proves: string
  /** Where the number comes from, in words. */
  source: string
  /** The page behind the number, when there is one. */
  sourceHref: string | null
}

const GOAL_DEFS: readonly GoalDef[] = [
  { key: 'founding_members', label: 'Paid Founding Members', unit: 'count', proves: 'Proof that people pay for Frequency', source: 'Spaces with a paid Founding Year, by card or by hand, counted on Money', sourceHref: '/admin/money' },
  { key: 'weekly_hosts', label: 'Outside hosts with weekly RSVPs', unit: 'count', proves: 'Proof the community grows beyond its founder', source: 'Counted on Host health', sourceHref: '/admin/hosts' },
  { key: 'mrr', label: 'Monthly recurring revenue', unit: 'cents', proves: 'Proof the business can sustain itself', source: 'Counted on Money', sourceHref: '/admin/money' },
  { key: 'grant', label: 'First grant or sponsorship', unit: 'cents', proves: 'Proof the community side can be funded', source: 'Entered by hand on this page', sourceHref: null },
  { key: 'council', label: "First Women's Council convened", unit: 'status', proves: 'The governance in place', source: 'Set by hand on this page', sourceHref: null },
  { key: 'rhythm', label: 'Documented operating rhythm', unit: 'status', proves: 'Weekly cadence, SOPs and a playbook someone else could pick up', source: 'Set by hand on this page', sourceHref: null },
]

// ── What is stored ──────────────────────────────────────────────────────────────────────────────

export interface GoalsSettings {
  /** The first day of year one, YYYY-MM-DD, or null while the COO seat is open. */
  yearOneStarts: string | null
  /** Only the targets that differ from DEFAULT_TARGETS. */
  targets: Partial<Record<TargetKey, number>>
  grant: { wonCents: number; fiscalSponsorLive: boolean; note: string }
  council: { status: ManualStatus; date: string | null; note: string }
  rhythm: { status: ManualStatus; date: string | null; note: string; link: string | null }
}

export const DEFAULT_GOALS_SETTINGS: GoalsSettings = {
  yearOneStarts: null,
  targets: {},
  grant: { wonCents: 0, fiscalSponsorLive: false, note: '' },
  council: { status: 'not_started', date: null, note: '' },
  rhythm: { status: 'not_started', date: null, note: '', link: null },
}

export const MAX_NOTE = 280
const MAX_COUNT_TARGET = 100_000
/** $100 million, in cents: a ceiling that only stops a typo. */
export const MAX_CENTS = 10_000_000_000

/** A real calendar day written YYYY-MM-DD. */
export function isDay(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false
  const ms = Date.parse(`${v}T00:00:00Z`)
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === v
}

/** A link a person may store: an https address, or a path on this site. Never javascript: or data:. */
export function isSafeLink(v: string): boolean {
  if (/^\/(?!\/)/.test(v)) return !/[\s\\]/.test(v)
  if (!/^https:\/\//i.test(v)) return false
  try {
    return new URL(v).protocol === 'https:'
  } catch {
    return false
  }
}

const day = z.string().trim().refine(isDay, 'Use a real date')
const dayOrNull = z.union([day, z.null()])
const note = z.string().trim().max(MAX_NOTE, `Keep the note under ${MAX_NOTE} characters`)
const status = z.enum(['not_started', 'in_progress', 'done'])
const cents = z.number().int('Use a whole number of cents').min(0, 'Cannot be below zero').max(MAX_CENTS, 'That amount is too large')
const countTarget = z.number().int('Use a whole number').min(1, 'A target must be at least 1').max(MAX_COUNT_TARGET, 'That target is too large')
const centsTarget = z.number().int('Use a whole number of cents').min(100, 'A target must be at least $1').max(MAX_CENTS, 'That target is too large')
const link = z.string().trim().max(500, 'That link is too long').refine(isSafeLink, 'Use a link that starts with https:// or a page on this site that starts with /')

const targetsSchema = z.object({ founding_members: countTarget, weekly_hosts: countTarget, mrr: centsTarget, grant: centsTarget }).partial()
const grantSchema = z.object({ wonCents: cents, fiscalSponsorLive: z.boolean(), note })
const councilSchema = z.object({ status, date: dayOrNull, note })
const rhythmSchema = z.object({ status, date: dayOrNull, note, link: z.union([link, z.null()]) })

/** What the edit form may send: any one section, or several. A section is always sent whole. */
export const goalsPatchSchema = z.object({
  yearOneStarts: dayOrNull.optional(),
  targets: targetsSchema.optional(),
  grant: grantSchema.optional(),
  council: councilSchema.optional(),
  rhythm: rhythmSchema.optional(),
})
export type GoalsPatch = z.infer<typeof goalsPatchSchema>

/** Read the stored text. A missing row, broken JSON or one bad section falls back to the default for
 *  that part only, so one bad field never wipes the rest. PURE. */
export function parseGoalsSettings(raw: string | null | undefined): GoalsSettings {
  let doc: Record<string, unknown> = {}
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : null
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) doc = parsed as Record<string, unknown>
  } catch {
    doc = {}
  }
  const start = dayOrNull.safeParse(doc.yearOneStarts)
  const targets: Partial<Record<TargetKey, number>> = {}
  const rawTargets = doc.targets && typeof doc.targets === 'object' ? (doc.targets as Record<string, unknown>) : {}
  for (const key of TARGET_KEYS) {
    const one = (key === 'mrr' || key === 'grant' ? centsTarget : countTarget).safeParse(rawTargets[key])
    if (one.success && one.data !== DEFAULT_TARGETS[key]) targets[key] = one.data
  }
  const grant = grantSchema.safeParse(doc.grant)
  const council = councilSchema.safeParse(doc.council)
  const rhythm = rhythmSchema.safeParse(doc.rhythm)
  return {
    yearOneStarts: start.success ? start.data : null,
    targets,
    grant: grant.success ? grant.data : DEFAULT_GOALS_SETTINGS.grant,
    council: council.success ? council.data : DEFAULT_GOALS_SETTINGS.council,
    rhythm: rhythm.success ? rhythm.data : DEFAULT_GOALS_SETTINGS.rhythm,
  }
}

/** Lay a patch over what is stored. A target set back to its default is dropped, not stored. PURE. */
export function applyGoalsPatch(current: GoalsSettings, patch: GoalsPatch): GoalsSettings {
  const targets: Partial<Record<TargetKey, number>> = { ...current.targets }
  for (const key of TARGET_KEYS) {
    const next = patch.targets?.[key]
    if (next === undefined) continue
    if (next === DEFAULT_TARGETS[key]) delete targets[key]
    else targets[key] = next
  }
  return {
    yearOneStarts: patch.yearOneStarts === undefined ? current.yearOneStarts : patch.yearOneStarts,
    targets,
    grant: patch.grant ?? current.grant,
    council: patch.council ?? current.council,
    rhythm: patch.rhythm ?? current.rhythm,
  }
}

/** The target in force for each numeric goal: the override when there is one, else the default. PURE. */
export function effectiveTargets(settings: GoalsSettings): Record<TargetKey, number> {
  return { ...DEFAULT_TARGETS, ...settings.targets }
}

// ── The year-one clock ──────────────────────────────────────────────────────────────────────────

export interface YearOneClock {
  /** unset: no start date (the COO seat is open). upcoming: the date is still ahead. */
  state: 'unset' | 'upcoming' | 'running' | 'over'
  startsOn: string | null
  /** The last day of year one (the day before the first anniversary). */
  endsOn: string | null
  /** How far through the year, 0 to 1. Null when the year has not started. */
  fraction: number | null
  /** Day 1 is the start date. Null when the year has not started. */
  day: number | null
  daysInYear: number | null
}

const DAY_MS = 86_400_000

/** Where today sits in year one. The year runs from the start date to the same date a year later. PURE. */
export function yearOneClock(startsOn: string | null, now: Date): YearOneClock {
  if (!startsOn || !isDay(startsOn)) return { state: 'unset', startsOn: null, endsOn: null, fraction: null, day: null, daysInYear: null }
  const start = Date.parse(`${startsOn}T00:00:00Z`)
  const first = new Date(start)
  const end = Date.UTC(first.getUTCFullYear() + 1, first.getUTCMonth(), first.getUTCDate())
  const endsOn = new Date(end - DAY_MS).toISOString().slice(0, 10)
  const daysInYear = Math.round((end - start) / DAY_MS)
  const t = now.getTime()
  if (t < start) return { state: 'upcoming', startsOn, endsOn, fraction: null, day: null, daysInYear }
  if (t >= end) return { state: 'over', startsOn, endsOn, fraction: 1, day: daysInYear, daysInYear }
  return { state: 'running', startsOn, endsOn, fraction: (t - start) / (end - start), day: Math.floor((t - start) / DAY_MS) + 1, daysInYear }
}

/** The straight line: what a goal needs by now to finish on the last day. A count rounds up (there is
 *  no part of a member), money rounds to the cent. Null when the year has not started. PURE. */
export function neededByNow(target: number, unit: GoalUnit, clock: YearOneClock): number | null {
  if (clock.fraction === null || unit === 'status') return null
  const exact = target * clock.fraction
  // `+ 0` and the floor at zero keep day one from reading as minus zero.
  return Math.max(0, unit === 'count' ? Math.ceil(exact - 1e-9) : Math.round(exact)) + 0
}

/** Percent of the way, 0 to 100, rounded down so 100 only ever means the target is met. PURE. */
export function goalPercent(current: number | null, target: number): number | null {
  if (current === null || !(target > 0)) return null
  return Math.max(0, Math.min(100, Math.floor((current / target) * 100)))
}

// ── The six goals ───────────────────────────────────────────────────────────────────────────────

export interface Goal {
  key: GoalKey
  label: string
  /** The value today, or null when its source did not answer. Never a stand-in zero. */
  current: number | null
  target: number
  unit: GoalUnit
  percent: number | null
  status: GoalStatus | null
  /** The page behind the number; this page for a goal entered by hand. */
  href: string
}

export interface GoalDetail extends Goal {
  proves: string
  source: string
  sourceHref: string | null
  /** True when a person typed the value on this page. */
  byHand: boolean
  /** What the straight line asks for today. Null with no clock, and for a status goal. */
  neededByNow: number | null
  /** True when the target is not the one on the COO page. */
  targetChanged: boolean
  /** Why there is no value, when there is none. */
  unavailable: string | null
  /** True when the value may be short because part of its source did not answer. */
  partial: boolean
}

interface GoalsInput {
  /** Null when the stored settings could not be read: hand-entered goals are then not available. */
  settings: GoalsSettings | null
  foundingMembers: number | null
  weeklyHosts: number | null
  mrrCents: number | null
  /** True when Money said its numbers may be short. */
  moneyPartial?: boolean
  /** THE SWAP POINT for the grants pipeline. Leave undefined and the grant amount is the one entered by
   *  hand. Pass `{ wonCents }` (null when the pipeline did not answer) and it replaces the hand entry. */
  grantPipeline?: { wonCents: number | null }
  now: Date
}

function numericStatus(current: number | null, target: number, unit: GoalUnit, clock: YearOneClock, met: boolean): GoalStatus | null {
  if (current === null) return null
  if (met) return 'done'
  if (clock.state === 'over') return 'behind'
  if (clock.state === 'running') return current >= (neededByNow(target, unit, clock) ?? 0) ? 'on_pace' : 'behind'
  return current > 0 ? 'in_progress' : 'not_started'
}

/** The six goals, in the order of the COO page. PURE. */
export function buildGoals(input: GoalsInput): { goals: GoalDetail[]; clock: YearOneClock; doneCount: number } {
  const settings = input.settings
  const targets = effectiveTargets(settings ?? DEFAULT_GOALS_SETTINGS)
  const clock = yearOneClock(settings?.yearOneStarts ?? null, input.now)
  const pipeline = input.grantPipeline

  const goals = GOAL_DEFS.map((def): GoalDetail => {
    const base = { key: def.key, label: def.label, unit: def.unit, proves: def.proves, source: def.source, sourceHref: def.sourceHref, href: def.sourceHref ?? GOALS_HREF, partial: false }

    if (def.unit === 'status') {
      const manual = settings ? (def.key === 'council' ? settings.council : settings.rhythm).status : null
      const current = manual === null ? null : manual === 'done' ? 1 : 0
      const status: GoalStatus | null = manual === null ? null : manual === 'done' ? 'done' : clock.state === 'over' ? 'behind' : manual
      return { ...base, current, target: 1, percent: goalPercent(current, 1), status, byHand: true, neededByNow: null, targetChanged: false, unavailable: manual === null ? 'What was entered by hand could not be read just now' : null }
    }

    const key = def.key as TargetKey
    const target = targets[key]
    const targetChanged = settings?.targets[key] !== undefined
    let current: number | null
    let unavailable: string | null = null
    let byHand = false
    let source = def.source
    let sourceHref = def.sourceHref
    let met: boolean

    if (key === 'grant') {
      if (pipeline) {
        current = pipeline.wonCents
        source = 'Won grants and sponsorships, counted on Grants'
        sourceHref = '/admin/grants'
        if (current === null) unavailable = 'The grants pipeline did not answer'
      } else {
        byHand = true
        current = settings ? settings.grant.wonCents : null
        if (current === null) unavailable = 'What was entered by hand could not be read just now'
      }
      // Done takes both halves: the money and the Foundation live under a fiscal sponsor.
      met = current !== null && current >= target && settings?.grant.fiscalSponsorLive === true
    } else {
      current = key === 'founding_members' ? input.foundingMembers : key === 'weekly_hosts' ? input.weeklyHosts : input.mrrCents
      if (current === null) unavailable = key === 'weekly_hosts' ? 'Host health could not be read just now' : 'Money could not be read just now'
      met = current !== null && current >= target
    }

    return {
      ...base,
      source,
      sourceHref,
      href: sourceHref ?? GOALS_HREF,
      current,
      target,
      percent: goalPercent(current, target),
      status: numericStatus(current, target, def.unit, clock, met),
      byHand,
      neededByNow: current === null ? null : neededByNow(target, def.unit, clock),
      targetChanged,
      unavailable,
      partial: key === 'mrr' && current !== null && input.moneyPartial === true,
    }
  })

  return { goals, clock, doneCount: goals.filter((g) => g.status === 'done').length }
}

// ── Words ───────────────────────────────────────────────────────────────────────────────────────

export const STATUS_LABEL: Record<GoalStatus, string> = {
  not_started: 'Not started',
  in_progress: 'In progress',
  done: 'Done',
  behind: 'Behind',
  on_pace: 'On pace',
}

/** Whole dollars with separators: 2000000 cents reads "$20,000". Cents show only when there are some. */
export function dollars(cents: number): string {
  const whole = cents % 100 === 0
  return `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 })}`
}

/** A goal's value in words, for its unit. A status goal has no number to print. */
export function formatGoalValue(value: number, unit: GoalUnit): string {
  return unit === 'cents' ? dollars(value) : value.toLocaleString('en-US')
}
