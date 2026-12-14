// THE DECISION LOG, THE RULES (LIVE-3746): what was decided, by whom, at which level, pure and tested.
//
// The COO role writes down three levels of decision ("Decision rights" on the Chief Operating Officer
// page). Until now a decision was made in chat and lost. This file holds every rule of the log:
//
//   Levels       1 the COO decides alone, 2 the COO and the Janitor decide together, 3 brought to the
//                Women's Council. DECISION_LEVELS carries each level's rule in plain words, and the page
//                prints them above the form so whoever logs a decision can see which level applies.
//   Status       proposed (waiting to be decided), decided, reversed.
//   Never lost   There is no delete. Reversing a decision keeps every original field and adds the date,
//                the person and the reason beside it. A reversed decision can no longer be edited.
//   Two names    A level 2 decision is made by two people, so it cannot be marked decided with one name.
//   The limit    Level 1 covers "spending up to an agreed limit". A level 1 decision whose amount is above
//                the agreed spending limit in the budget settings is flagged: it is a level 2 decision.
//   Review       A decided decision whose review-by date has come is up for review.
//
// Client-safe: no server imports. Days are YYYY-MM-DD in the home time zone.

import { z } from '@/lib/validation'
import { needsBoth } from './budget-core'
import { MAX_CENTS, isDay, isSafeLink } from './goals-core'

export const DECISIONS_HREF = '/admin/decisions'

type Level = 1 | 2 | 3

interface LevelDef {
  level: Level
  /** Who decides, as a short heading. */
  who: string
  /** What belongs at this level, in the words of the COO role. */
  rule: string
  /** What a waiting decision at this level still needs. Null when one person can decide it. */
  needs: string | null
}

export const DECISION_LEVELS: readonly LevelDef[] = [
  {
    level: 1,
    who: 'The COO decides alone',
    rule: 'Day-to-day operations, the program schedule, onboarding and supporting hosts and Crew, vendors and tools within budget, spending up to the agreed limit, and grant applications.',
    needs: null,
  },
  {
    level: 2,
    who: 'The COO and the Janitor decide together',
    rule: 'The yearly budget and priorities, what gets built next on the platform, new programs or products, hiring for new roles, pricing, and spending above the agreed limit.',
    needs: 'Needs both of you',
  },
  {
    level: 3,
    who: "Brought to the Women's Council",
    rule: "The Sacred Five, changes to the mission or the Living Charter, appointing or removing leadership, and where the community's share of profit goes.",
    needs: "Goes to the Women's Council",
  },
]

const AREA_KEYS = ['community', 'hosts', 'spaces', 'operations', 'money', 'foundation', 'product'] as const
type AreaKey = (typeof AREA_KEYS)[number]

/** The six areas the COO owns, and the one the Janitor keeps. */
export const DECISION_AREAS: readonly { key: AreaKey; label: string }[] = [
  { key: 'community', label: 'Community and programs' },
  { key: 'hosts', label: 'Hosts and volunteers' },
  { key: 'spaces', label: 'Spaces and partners' },
  { key: 'operations', label: 'Operations and systems' },
  { key: 'money', label: 'Money' },
  { key: 'foundation', label: 'Foundation' },
  { key: 'product', label: 'Product and brand' },
]

const STATUS_KEYS = ['proposed', 'decided', 'reversed'] as const
type DecisionStatus = (typeof STATUS_KEYS)[number]

export const STATUS_LABEL: Record<DecisionStatus, string> = { proposed: 'Waiting to be decided', decided: 'Decided', reversed: 'Reversed' }

export const MAX_TITLE = 160
export const MAX_DECISION = 600
export const MAX_WHY = 1000
export const MAX_DECISION_LINKS = 3
const MAX_SIGNERS = 20
/** How far back "decided lately" looks. */
export const RECENT_DAYS = 30

interface DecisionLink {
  label: string
  url: string
}

export interface Decision {
  id: string
  title: string
  decision: string
  why: string
  level: Level
  area: AreaKey
  status: DecisionStatus
  /** Profile ids of who decided. Empty while it is proposed. */
  decidedBy: string[]
  decidedOn: string | null
  amountCents: number | null
  reviewOn: string | null
  links: DecisionLink[]
  reversedOn: string | null
  reversedBy: string | null
  reversalNote: string
  createdAt: string | null
}

type Row = Record<string, unknown>
const text = (v: unknown): string => (typeof v === 'string' ? v : '')
const dayOrNull = (v: unknown): string | null => (typeof v === 'string' && isDay(v.slice(0, 10)) ? v.slice(0, 10) : null)
const isArea = (v: unknown): v is AreaKey => typeof v === 'string' && (AREA_KEYS as readonly string[]).includes(v)
const isStatus = (v: unknown): v is DecisionStatus => typeof v === 'string' && (STATUS_KEYS as readonly string[]).includes(v)

/** One stored row as the page reads it. A row this file cannot understand is dropped, not guessed. PURE. */
export function toDecision(r: Row): Decision | null {
  const level = Number(r.level)
  if (typeof r.id !== 'string' || !text(r.title) || (level !== 1 && level !== 2 && level !== 3) || !isArea(r.area) || !isStatus(r.status)) return null
  const amount = r.amount_cents === null || r.amount_cents === undefined ? null : Number(r.amount_cents)
  const links = (Array.isArray(r.links) ? r.links : [])
    .map((l) => (l && typeof l === 'object' ? { label: text((l as Row).label) || 'Link', url: text((l as Row).url) } : null))
    .filter((l): l is DecisionLink => !!l && isSafeLink(l.url))
  return {
    id: r.id,
    title: text(r.title),
    decision: text(r.decision),
    why: text(r.why),
    level,
    area: r.area,
    status: r.status,
    decidedBy: (Array.isArray(r.decided_by) ? r.decided_by : []).filter((id): id is string => typeof id === 'string'),
    decidedOn: dayOrNull(r.decided_on),
    amountCents: amount !== null && Number.isFinite(amount) ? amount : null,
    reviewOn: dayOrNull(r.review_on),
    links,
    reversedOn: dayOrNull(r.reversed_on),
    reversedBy: typeof r.reversed_by === 'string' ? r.reversed_by : null,
    reversalNote: text(r.reversal_note),
    createdAt: typeof r.created_at === 'string' ? r.created_at : null,
  }
}

// ── What the forms send ─────────────────────────────────────────────────────────────────────────

const day = z.string().trim().refine(isDay, 'Use a real date')
const dayOrEmpty = z.union([day, z.literal('')]).transform((v) => v || null)

/** Add a decision (no id) or change one. Reversing is its own form. */
export const decisionFormSchema = z
  .object({
    id: z.union([z.uuid(), z.null()]),
    title: z.string().trim().min(1, 'Give it a title').max(MAX_TITLE),
    decision: z.string().trim().min(1, 'Say what was decided').max(MAX_DECISION),
    why: z.string().trim().max(MAX_WHY),
    level: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    area: z.enum(AREA_KEYS),
    status: z.enum(['proposed', 'decided']),
    decidedBy: z.array(z.uuid()).max(MAX_SIGNERS),
    decidedOn: dayOrEmpty,
    amountCents: z.union([z.number().int().min(0).max(MAX_CENTS), z.null()]),
    reviewOn: dayOrEmpty,
    links: z
      .array(z.object({ label: z.string().trim().max(80), url: z.string().trim().max(500) }))
      .max(MAX_DECISION_LINKS * 2)
      .transform((rows) => rows.filter((l) => l.url !== ''))
      .pipe(z.array(z.object({ label: z.string(), url: z.string().refine(isSafeLink, 'A link must start with https:// or, for a page on this site, with /') })).max(MAX_DECISION_LINKS)),
  })
  .superRefine((d, ctx) => {
    if (d.status !== 'decided') return
    if (!d.decidedOn) ctx.addIssue({ code: 'custom', path: ['decidedOn'], message: 'A decision that was made needs its date' })
    const people = new Set(d.decidedBy).size
    if (people < 1) ctx.addIssue({ code: 'custom', path: ['decidedBy'], message: 'Say who decided' })
    else if (d.level === 2 && people < 2) ctx.addIssue({ code: 'custom', path: ['decidedBy'], message: 'A level 2 decision is made by two people' })
  })
export type DecisionInput = z.infer<typeof decisionFormSchema>

export const reversalSchema = z.object({
  id: z.uuid(),
  reversedOn: day,
  note: z.string().trim().min(1, 'Say why it was reversed').max(MAX_DECISION),
})
export type ReversalInput = z.infer<typeof reversalSchema>

/** The columns a saved form writes. While a decision is only proposed it has no date and no signers. PURE. */
export function decisionColumns(d: DecisionInput): Row {
  const decided = d.status === 'decided'
  return {
    title: d.title,
    decision: d.decision,
    why: d.why || null,
    level: d.level,
    area: d.area,
    status: d.status,
    decided_by: decided ? [...new Set(d.decidedBy)] : [],
    decided_on: decided ? d.decidedOn : null,
    amount_cents: d.amountCents,
    review_on: d.reviewOn,
    links: d.links.map((l) => ({ label: l.label || 'Link', url: l.url })),
  }
}

// ── The rules ───────────────────────────────────────────────────────────────────────────────────

/** True when a level 1 decision carries an amount above what the COO may spend alone: it is then a
 *  level 2 decision. No agreed limit, no amount or a higher level means nothing is flagged. PURE. */
export function aboveAgreedLimit(d: Pick<Decision, 'level' | 'amountCents'>, agreedLimitCents: number | null): boolean {
  return d.level === 1 && d.amountCents !== null && needsBoth(d.amountCents, agreedLimitCents)
}

/** A day `days` before or after another, YYYY-MM-DD. PURE. */
export function shiftDay(dayKey: string, days: number): string {
  return new Date(Date.parse(`${dayKey}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)
}

export interface DecisionFilters {
  level: Level | null
  area: AreaKey | null
  /** Null is the log's default: everything that was decided, reversed or not. */
  status: DecisionStatus | null
}

/** Read the filters out of the address. Anything unknown is no filter. PURE. */
export function parseDecisionFilters(raw: { level?: string; area?: string; status?: string }): DecisionFilters {
  const level = Number(raw.level)
  return {
    level: level === 1 || level === 2 || level === 3 ? level : null,
    area: isArea(raw.area) ? raw.area : null,
    status: isStatus(raw.status) ? raw.status : null,
  }
}

const newestFirst = (a: Decision, b: Decision): number =>
  (b.decidedOn ?? '').localeCompare(a.decidedOn ?? '') || (b.createdAt ?? '').localeCompare(a.createdAt ?? '')

interface DecisionCounts {
  /** Proposed, not yet decided. */
  waiting: number
  /** Of those, the ones one person cannot decide (level 2 and 3). */
  waitingLevel2Plus: number
  /** Decided in the last 30 days, counting any that were reversed since. */
  decided30d: number
  /** Decided, with a review-by date that has come. */
  upForReview: number
}

interface DecisionBoard extends DecisionCounts {
  /** Proposed: level 3 first, then 2, then 1, oldest first inside a level. */
  waitingList: Decision[]
  /** Decided and due a second look, the longest overdue first. */
  reviewList: Decision[]
  /** The log under the filters, newest first. */
  log: Decision[]
  total: number
}

/** Everything the page lists, from the stored decisions. PURE. */
export function buildDecisions(decisions: readonly Decision[], today: string, filters: DecisionFilters = { level: null, area: null, status: null }): DecisionBoard {
  const waitingList = decisions
    .filter((d) => d.status === 'proposed')
    .sort((a, b) => b.level - a.level || (a.createdAt ?? '').localeCompare(b.createdAt ?? ''))
  const reviewList = decisions
    .filter((d) => d.status === 'decided' && d.reviewOn !== null && d.reviewOn <= today)
    .sort((a, b) => (a.reviewOn ?? '').localeCompare(b.reviewOn ?? ''))
  const since = shiftDay(today, -RECENT_DAYS)
  const log = decisions
    .filter((d) => (filters.status ? d.status === filters.status : d.status !== 'proposed'))
    .filter((d) => (filters.level ? d.level === filters.level : true))
    .filter((d) => (filters.area ? d.area === filters.area : true))
    .sort(newestFirst)
  return {
    waiting: waitingList.length,
    waitingLevel2Plus: waitingList.filter((d) => d.level > 1).length,
    decided30d: decisions.filter((d) => d.status !== 'proposed' && d.decidedOn !== null && d.decidedOn > since && d.decidedOn <= today).length,
    upForReview: reviewList.length,
    waitingList,
    reviewList,
    log,
    total: decisions.length,
  }
}
