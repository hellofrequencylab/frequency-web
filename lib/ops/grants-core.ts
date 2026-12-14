// GRANTS AND SPONSORS, THE RULES (LIVE-3745): pure and tested.
//
// A grant or a sponsorship is a DEAL: one row in crm_deals on Frequency's own pipeline, told apart by its
// lane (crm_deals.source = 'grant' or 'sponsorship', registered in lib/crm/stage-templates.ts). So it shows
// on the Pipeline board, opens as a Deal, takes follow-ups and lands on Today like any other Deal. The Deal
// already holds four of the things a grant needs:
//
//   title                  the program (a grant) or the sponsor's name (a sponsorship)
//   value                  the amount asked for, in dollars
//   expected_close_date    the application deadline (a grant) or the day a sponsor is expected to commit
//   status, closed_at      open, won or lost, and when it closed
//
// What a Deal has no column for lives in ops_grant_details, one row per Deal: the funder, the stage inside
// the lane, the amount awarded, the decision date, report due dates, restricted or not, which entity
// applies, links to the documents and a note.
//
// STAGES. The Pipeline board's columns belong to the whole Space, so a lane cannot have its own columns
// there. Each lane's own stage is stored in the details row instead, and every stage is open, won or lost:
//
//   Grant         Researching, Preparing, Submitted (open) · Awarded, Reporting (won) · Declined (lost)
//   Sponsorship   Lead, Pitched, Negotiating (open) · Committed, Paid (won) · Declined (lost)
//
// THE DEAL WINS A DISAGREEMENT. Saving a stage here moves the Deal to the matching open, won or lost column.
// If someone then moves the Deal on the board, the stage stored here may no longer fit; `effectiveStage`
// reads the Deal's status first and falls back to the first stage of that kind. A Deal with no details row
// (the table is not there yet, or it was added on the board) reads the same way.
//
// WON is a grant that is Awarded or Reporting, or a sponsorship that is Committed or Paid. The amount is the
// amount awarded when one is entered, else the amount asked for.
//
// Client-safe: no server imports.

import { z } from '@/lib/validation'
import { isDay, isSafeLink } from './goals-core'

export const GRANTS_HREF = '/admin/grants'
/** The table that holds what a Deal has no column for. */
export const GRANT_DETAILS_TABLE = 'ops_grant_details'

/** The two lanes, as stored in crm_deals.source. */
export const GRANT_KINDS = ['grant', 'sponsorship'] as const
export type GrantKind = (typeof GRANT_KINDS)[number]
export type DealStatus = 'open' | 'won' | 'lost'

export function isGrantKind(v: unknown): v is GrantKind {
  return v === 'grant' || v === 'sponsorship'
}

interface GrantStage {
  id: string
  label: string
  /** Where the Deal sits on the Pipeline board while it is in this stage. */
  kind: DealStatus
  /** True while the ask is out and no answer is back: its amount counts as requested and pending. */
  pending: boolean
}

const stage = (id: string, label: string, kind: DealStatus, pending = false): GrantStage => ({ id, label, kind, pending })

export const GRANT_STAGES: Readonly<Record<GrantKind, readonly GrantStage[]>> = {
  grant: [
    stage('researching', 'Researching', 'open'),
    stage('preparing', 'Preparing', 'open'),
    stage('submitted', 'Submitted', 'open', true),
    stage('awarded', 'Awarded', 'won'),
    stage('reporting', 'Reporting', 'won'),
    stage('declined', 'Declined', 'lost'),
  ],
  sponsorship: [
    stage('lead', 'Lead', 'open'),
    stage('pitched', 'Pitched', 'open', true),
    stage('negotiating', 'Negotiating', 'open', true),
    stage('committed', 'Committed', 'won'),
    stage('paid', 'Paid', 'won'),
    stage('declined', 'Declined', 'lost'),
  ],
}

export const KIND_LABEL: Record<GrantKind, string> = { grant: 'Grant', sponsorship: 'Sponsorship' }
export const ENTITY_LABEL = { foundation: 'Foundation, through the fiscal sponsor', labs: 'Labs' } as const
type GrantEntity = keyof typeof ENTITY_LABEL

/** The stage a Deal is in. The Deal's own status wins: a stored stage of another kind is ignored. PURE. */
export function effectiveStage(kind: GrantKind, stored: string | null | undefined, status: DealStatus): GrantStage {
  const stages = GRANT_STAGES[kind]
  const hit = stages.find((s) => s.id === stored)
  if (hit && hit.kind === status) return hit
  return stages.find((s) => s.kind === status) ?? stages[0]!
}

// ── What is stored beside the Deal ──────────────────────────────────────────────────────────────

interface GrantReport {
  due: string
  done: boolean
}
interface GrantLink {
  label: string
  url: string
}
export interface GrantDetails {
  stage: string | null
  funder: string
  awardedCents: number | null
  decisionExpected: string | null
  reports: GrantReport[]
  /** Null means nobody has said yet. */
  restricted: boolean | null
  entity: GrantEntity | null
  links: GrantLink[]
  note: string
}

export const EMPTY_DETAILS: GrantDetails = { stage: null, funder: '', awardedCents: null, decisionExpected: null, reports: [], restricted: null, entity: null, links: [], note: '' }

export const MAX_REPORTS = 6
export const MAX_LINKS = 5
export const MAX_GRANT_NOTE = 1000
const MAX_NAME = 160
/** $100 million, in cents: a ceiling that only stops a typo. */
const MAX_CENTS = 10_000_000_000

/** Read one ops_grant_details row. Anything malformed falls back to empty for that field only. PURE. */
export function parseDetailsRow(row: Record<string, unknown> | null | undefined): GrantDetails {
  if (!row) return EMPTY_DETAILS
  const text = (v: unknown) => (typeof v === 'string' ? v : '')
  const dayOrNull = (v: unknown) => (typeof v === 'string' && isDay(v.slice(0, 10)) ? v.slice(0, 10) : null)
  const awarded = typeof row.awarded_cents === 'number' ? row.awarded_cents : typeof row.awarded_cents === 'string' && /^\d+$/.test(row.awarded_cents) ? Number(row.awarded_cents) : null
  const reports = (Array.isArray(row.reports) ? row.reports : [])
    .map((r): GrantReport | null => {
      const due = dayOrNull((r as { due?: unknown } | null)?.due)
      return due ? { due, done: (r as { done?: unknown }).done === true } : null
    })
    .filter((r): r is GrantReport => r !== null)
    .sort((a, b) => a.due.localeCompare(b.due))
  const links = (Array.isArray(row.links) ? row.links : [])
    .map((l): GrantLink | null => {
      const url = text((l as { url?: unknown } | null)?.url)
      return isSafeLink(url) ? { url, label: text((l as { label?: unknown }).label) || 'Document' } : null
    })
    .filter((l): l is GrantLink => l !== null)
  return {
    stage: text(row.stage) || null,
    funder: text(row.funder),
    awardedCents: awarded !== null && Number.isSafeInteger(awarded) && awarded >= 0 ? awarded : null,
    decisionExpected: dayOrNull(row.decision_expected),
    reports,
    restricted: typeof row.restricted === 'boolean' ? row.restricted : null,
    entity: row.entity === 'foundation' || row.entity === 'labs' ? row.entity : null,
    links,
    note: text(row.note),
  }
}

// ── The form ────────────────────────────────────────────────────────────────────────────────────

/** Dollars as typed ("25,000" or "$25000.50") to cents. Empty is null; anything else that is not an
 *  amount is undefined, so a caller can tell "left empty" from "typed wrong". PURE. */
export function parseDollars(raw: string): number | null | undefined {
  const clean = raw.replace(/[$,\s]/g, '')
  if (clean === '') return null
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return undefined
  const cents = Math.round(Number(clean) * 100)
  return cents <= MAX_CENTS ? cents : undefined
}

const day = z.string().refine(isDay, 'Use a real date')
const optionalDay = z.union([day, z.literal('')]).transform((v) => v || null)
const amount = (what: string) =>
  z.string().transform((raw, ctx) => {
    const cents = parseDollars(raw)
    if (cents === undefined) {
      ctx.addIssue({ code: 'custom', message: `Type the amount ${what} in dollars, like 25000.` })
      return z.NEVER
    }
    return cents
  })

/** What the add and edit form sends, cleaned. The stage is checked against the lane after parsing. */
export const grantFormSchema = z.object({
  dealId: z.union([z.uuid(), z.literal('')]).transform((v) => v || null),
  kind: z.enum(GRANT_KINDS),
  title: z.string().trim().min(1, 'Give it a name.').max(MAX_NAME, 'That name is too long.'),
  funder: z.string().trim().max(MAX_NAME, 'That funder name is too long.'),
  requested: amount('asked for'),
  awarded: amount('awarded'),
  stage: z.string().trim().max(40),
  deadline: optionalDay,
  decisionExpected: optionalDay,
  restricted: z.enum(['', 'yes', 'no']).transform((v) => (v === '' ? null : v === 'yes')),
  entity: z.enum(['', 'foundation', 'labs']).transform((v) => v || null),
  reports: z
    .array(z.object({ due: z.string(), done: z.boolean() }))
    .max(MAX_REPORTS * 2)
    .transform((rows) => rows.filter((r) => r.due !== ''))
    .pipe(z.array(z.object({ due: day, done: z.boolean() })).max(MAX_REPORTS, `Keep it to ${MAX_REPORTS} report dates.`)),
  links: z
    .array(z.object({ label: z.string().trim().max(80), url: z.string().trim().max(500) }))
    .max(MAX_LINKS * 2)
    .transform((rows) => rows.filter((l) => l.url !== ''))
    .pipe(z.array(z.object({ label: z.string(), url: z.string().refine(isSafeLink, 'A document link must start with https:// or, for a page on this site, with /') })).max(MAX_LINKS)),
  note: z.string().trim().max(MAX_GRANT_NOTE, 'Keep the note shorter.'),
})
type GrantForm = z.infer<typeof grantFormSchema>

/** The details row a parsed form stores. PURE. */
export function detailsFromForm(form: GrantForm, stageId: string): GrantDetails {
  return {
    stage: stageId,
    funder: form.funder,
    awardedCents: form.awarded,
    decisionExpected: form.kind === 'grant' ? form.decisionExpected : null,
    reports: [...form.reports].sort((a, b) => a.due.localeCompare(b.due)),
    restricted: form.restricted,
    entity: form.entity,
    links: form.links.map((l) => ({ url: l.url, label: l.label || 'Document' })),
    note: form.note,
  }
}

// ── One row on the page ─────────────────────────────────────────────────────────────────────────

/** A Deal in one of the two lanes, as the loader read it. */
export interface GrantDealIn {
  id: string
  title: string
  kind: GrantKind
  status: DealStatus
  /** crm_deals.value: dollars. */
  valueDollars: number
  /** crm_deals.expected_close_date. */
  deadline: string | null
  /** The home-zone day the Deal closed, when it has. */
  closedOn: string | null
}
/** An open follow-up on a Deal (crm_tasks). */
export interface GrantTaskIn {
  dealId: string
  title: string
  /** The home-zone day it is due, when it has one. */
  dueOn: string | null
}

export interface GrantRow {
  id: string
  kind: GrantKind
  title: string
  stage: GrantStage
  details: GrantDetails
  requestedCents: number
  /** What counts as won for this row: the amount awarded, else the amount asked for. Null unless won. */
  wonCents: number | null
  deadline: string | null
  closedOn: string | null
  /** The soonest open follow-up, or null when there is none. */
  nextStep: { title: string; dueOn: string | null; overdue: boolean } | null
  /** Plain words for what is late on this row. */
  late: string[]
  /** The Deal's own page. */
  href: string
}

const DAY_MS = 86_400_000
/** Whole days from one calendar day to another. PURE. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS)
}

/** The word for a Deal's own date, by lane. */
export const DEADLINE_LABEL: Record<GrantKind, string> = { grant: 'Application deadline', sponsorship: 'Expected to commit by' }

/** The rows of the page: each Deal with its details, its stage, its next step and what is late. PURE. */
export function buildGrantRows(input: { deals: readonly GrantDealIn[]; details: ReadonlyMap<string, GrantDetails>; tasks: readonly GrantTaskIn[]; today: string }): GrantRow[] {
  const { today } = input
  const nextByDeal = new Map<string, GrantTaskIn>()
  // Soonest dated follow-up first; one with no date only when nothing is dated.
  for (const t of [...input.tasks].sort((a, b) => (a.dueOn ?? '9999').localeCompare(b.dueOn ?? '9999'))) {
    if (!nextByDeal.has(t.dealId)) nextByDeal.set(t.dealId, t)
  }
  return input.deals
    .map((deal): GrantRow => {
      const details = input.details.get(deal.id) ?? EMPTY_DETAILS
      const st = effectiveStage(deal.kind, details.stage, deal.status)
      const requestedCents = Math.max(0, Math.round((Number(deal.valueDollars) || 0) * 100))
      const task = nextByDeal.get(deal.id) ?? null
      const late: string[] = []
      // A deadline is only late while the thing it is for has not happened yet.
      if (st.kind === 'open' && !st.pending && deal.deadline && deal.deadline < today) late.push(deal.kind === 'grant' ? 'Application deadline passed' : 'Commit date passed')
      if (st.pending && details.decisionExpected && details.decisionExpected < today) late.push('Decision is overdue')
      if (st.kind === 'won' && details.reports.some((r) => !r.done && r.due < today)) late.push('Report is late')
      if (task?.dueOn && task.dueOn < today) late.push('Follow-up is late')
      return {
        id: deal.id,
        kind: deal.kind,
        title: deal.title,
        stage: st,
        details,
        requestedCents,
        wonCents: st.kind === 'won' ? (details.awardedCents ?? requestedCents) : null,
        deadline: deal.deadline,
        closedOn: deal.closedOn,
        nextStep: task ? { title: task.title, dueOn: task.dueOn, overdue: !!task.dueOn && task.dueOn < today } : null,
        late,
        href: `/admin/crm/pipeline/${deal.id}`,
      }
    })
    .sort((a, b) => (a.deadline ?? '9999').localeCompare(b.deadline ?? '9999') || a.title.localeCompare(b.title))
}

/** One lane's rows, grouped by stage in stage order. Every stage is listed, empty or not. PURE. */
export function groupByStage(rows: readonly GrantRow[], kind: GrantKind): { stage: GrantStage; rows: GrantRow[] }[] {
  return GRANT_STAGES[kind].map((st) => ({ stage: st, rows: rows.filter((r) => r.kind === kind && r.stage.id === st.id) }))
}

// ── Deadlines ───────────────────────────────────────────────────────────────────────────────────

export interface GrantDeadline {
  dealId: string
  what: 'application' | 'commitment' | 'decision' | 'report'
  /** "Application deadline", "Decision expected", "Report due", "Expected to commit by". */
  label: string
  title: string
  date: string
  /** Days from today. Below zero is late. */
  daysAway: number
  href: string
}

export const DEADLINE_HORIZON_DAYS = 90

/** Every date still ahead of a row, plus the ones already missed, soonest first. An application or commit
 *  date counts until the ask is out; a decision date while it is out; a report date once it is won and
 *  until the report is marked done. PURE. */
export function buildDeadlines(rows: readonly GrantRow[], today: string, horizonDays = DEADLINE_HORIZON_DAYS): GrantDeadline[] {
  const out: GrantDeadline[] = []
  const add = (row: GrantRow, what: GrantDeadline['what'], label: string, date: string) => {
    const daysAway = daysBetween(today, date)
    if (daysAway <= horizonDays) out.push({ dealId: row.id, what, label, title: row.title, date, daysAway, href: row.href })
  }
  for (const row of rows) {
    if (row.stage.kind === 'open' && !row.stage.pending && row.deadline) add(row, row.kind === 'grant' ? 'application' : 'commitment', DEADLINE_LABEL[row.kind], row.deadline)
    if (row.kind === 'sponsorship' && row.stage.pending && row.deadline) add(row, 'commitment', DEADLINE_LABEL.sponsorship, row.deadline)
    if (row.stage.pending && row.details.decisionExpected) add(row, 'decision', 'Decision expected', row.details.decisionExpected)
    if (row.stage.kind === 'won') for (const r of row.details.reports) if (!r.done) add(row, 'report', 'Report due', r.due)
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title))
}

// ── The numbers ─────────────────────────────────────────────────────────────────────────────────

export interface GrantsSummary {
  /** Won grants and sponsorships, in cents. Null when the pipeline could not be read. */
  wonCents: number | null
  /** The goal: $25,000 unless the owner changed it on Goals. */
  targetCents: number
  /** Asked for and waiting on an answer. */
  pendingCents: number | null
  /** Grants and sponsorships still in play. */
  openCount: number | null
  /** The soonest date that is today or later. */
  nextDeadline: { label: string; date: string } | null
  /** Grant applications due in the next 30 days. */
  dueSoonCount: number | null
  available: boolean
  href: typeof GRANTS_HREF
}

export interface GrantsNumbers {
  wonCents: number
  wonCount: number
  pendingCents: number
  pendingCount: number
  openCount: number
  nextDeadline: { label: string; date: string } | null
  dueSoonCount: number
  /** Reports not marked done that are late or due in the next 30 days. */
  reportsDue: number
  lateCount: number
}

export const DUE_SOON_DAYS = 30

/** The top numbers. `window` is the year-one window, or null to count everything ever won. A won row
 *  with no close date is counted, since it cannot be shown to fall outside the window. PURE. */
export function summarizeGrants(rows: readonly GrantRow[], deadlines: readonly GrantDeadline[], window: { start: string; end: string } | null): GrantsNumbers {
  const won = rows.filter((r) => r.wonCents !== null && (!window || !r.closedOn || (r.closedOn >= window.start && r.closedOn <= window.end)))
  const pending = rows.filter((r) => r.stage.pending)
  const next = deadlines.find((d) => d.daysAway >= 0) ?? null
  return {
    wonCents: won.reduce((sum, r) => sum + (r.wonCents ?? 0), 0),
    wonCount: won.length,
    pendingCents: pending.reduce((sum, r) => sum + r.requestedCents, 0),
    pendingCount: pending.length,
    openCount: rows.filter((r) => r.stage.kind === 'open').length,
    nextDeadline: next ? { label: `${next.label}: ${next.title}`, date: next.date } : null,
    dueSoonCount: deadlines.filter((d) => d.what === 'application' && d.daysAway >= 0 && d.daysAway <= DUE_SOON_DAYS).length,
    reportsDue: deadlines.filter((d) => d.what === 'report' && d.daysAway <= DUE_SOON_DAYS).length,
    lateCount: rows.filter((r) => r.late.length > 0).length,
  }
}
