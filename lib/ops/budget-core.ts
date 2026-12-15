// BUDGET AND SPEND, THE RULES (LIVE-3744): what Frequency spends each month against a limit, pure and tested.
//
// The COO role owns the budget ("vendors and tools within budget; spending up to an agreed limit"), and
// until now nobody could see a month's spend in one place. This file holds every rule:
//
//   Categories       Eight, fixed (CATEGORIES below). Two are read live: AI (the ai_usage ledger) and Ads
//                    (Google Ads cost as Google Analytics reports it). The other six have no billing read
//                    wired, so a person enters the month's amount by hand.
//   A month's spend  For one category: its base (the live number, or the amount entered by hand) plus any
//                    dated one-off entries in that category that month. A live category whose read did not
//                    answer falls back to an amount entered by hand when there is one, and says so.
//   Never a zero     Nothing entered is `spentCents: null` and reads "not entered". A read that failed is
//                    "not available". Neither is ever shown as $0. Typing 0 is how a person says "nothing
//                    was spent".
//   Over             Spent above the limit. The page says it in words as well as colour.
//   Stale            A category entered by hand with nothing entered for the month that is running.
//   Projection       Only the live categories are projected: month to date, divided by the days gone,
//                    times the days in the month. Everything entered by hand is taken as entered. It is an
//                    estimate and is labelled as one.
//   Needs both       A one-off entry above the agreed spending limit (COO decision level 1: "spending up to
//                    an agreed limit") is flagged for both the COO and the Janitor.
//
// Client-safe: no server imports. Months are read in the home time zone, like Money.

import { z } from '@/lib/validation'
import { HOME_TZ } from '@/lib/time/home-zone'
import { isDay } from './goals-core'
import { lastMonthKeys, monthLabel } from './money-core'

export const BUDGET_HREF = '/admin/budget'
/** The one platform_settings key that holds the limits and the agreed spending limit. */
export const BUDGET_SETTINGS_KEY = 'ops_budget'
/** This month and the five before it. */
export const HISTORY_MONTHS = 6

export const CATEGORY_KEYS = ['hosting', 'database', 'ads', 'ai', 'email', 'payments', 'tools', 'other'] as const
type CategoryKey = (typeof CATEGORY_KEYS)[number]

interface CategoryDef {
  key: CategoryKey
  label: string
  /** Who the money goes to, in words. */
  vendors: string
  /** Where the live number comes from. Null for a category entered by hand. */
  live: string | null
  /** Why it is entered by hand, or what the live number does and does not cover. */
  about: string
}

export const CATEGORIES: readonly CategoryDef[] = [
  { key: 'hosting', label: 'Hosting', vendors: 'Vercel', live: null, about: 'No billing read is wired for Vercel. Enter the month from the Vercel invoice.' },
  { key: 'database', label: 'Database', vendors: 'Supabase', live: null, about: 'No billing read is wired for Supabase. Enter the month from the Supabase invoice.' },
  { key: 'ads', label: 'Ads', vendors: 'Google Ads', live: 'Google Ads cost, as Google Analytics reports it', about: 'Read from Google Analytics, which can run up to a day behind Google Ads. The invoice is the final word.' },
  { key: 'ai', label: 'AI', vendors: 'Anthropic, OpenAI', live: 'The AI usage ledger: every paid model call the site makes', about: 'Counts what the site itself spends on model calls. A subscription or a tool bought outside the site goes in as a one-off entry.' },
  { key: 'email', label: 'Email', vendors: 'Resend, Google Workspace inboxes', live: null, about: 'Email is billed by plan, not by send. Enter the month from the Resend and Google Workspace invoices.' },
  { key: 'payments', label: 'Payment fees', vendors: 'Stripe processing', live: null, about: 'What Stripe keeps on each payment is not in the data this site reads. Enter the month from the Stripe balance report.' },
  { key: 'tools', label: 'Domains and tools', vendors: 'Domain renewals, software subscriptions', live: null, about: 'No single bill. Enter a monthly amount, or add each renewal as a one-off entry.' },
  { key: 'other', label: 'Other', vendors: 'Anything that fits nowhere else', live: null, about: 'Enter a monthly amount, or add one-off entries.' },
]

const isCategory = (v: unknown): v is CategoryKey => typeof v === 'string' && (CATEGORY_KEYS as readonly string[]).includes(v)

// ── What is stored ──────────────────────────────────────────────────────────────────────────────

export interface BudgetSettings {
  /** The monthly limit per category, in cents. A category with no limit is simply absent. */
  limits: Partial<Record<CategoryKey, number>>
  /** What the COO may spend on one thing without asking. Null until it is agreed. */
  agreedLimitCents: number | null
}

export const DEFAULT_BUDGET_SETTINGS: BudgetSettings = { limits: {}, agreedLimitCents: null }

/** $1 million, in cents: a ceiling that only stops a typo. */
const MAX_SPEND_CENTS = 100_000_000
export const MAX_VENDOR = 80
export const MAX_SPEND_NOTE = 280

const cents = z.number().int('Use a whole number of cents').min(0, 'An amount cannot be below zero').max(MAX_SPEND_CENTS, 'That amount is too large')
const centsOrNull = z.union([cents, z.null()])
const category = z.enum(CATEGORY_KEYS)
const note = z.string().trim().max(MAX_SPEND_NOTE, `Keep the note under ${MAX_SPEND_NOTE} characters`)

/** A real month written YYYY-MM. */
export function isMonthKey(v: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(v)
}

/** What the limits form sends: every category (null clears its limit) and the agreed spending limit. */
export const budgetSettingsSchema = z.object({
  limits: z.record(category, centsOrNull),
  agreedLimitCents: centsOrNull,
})

/** What the monthly form sends: one month, and for each by-hand category an amount (null clears it). */
export const monthAmountsSchema = z.object({
  month: z.string().refine(isMonthKey, 'Pick a month'),
  amounts: z.array(z.object({ category, cents: centsOrNull, note })).min(1).max(CATEGORY_KEYS.length),
})
export type MonthAmountsInput = z.infer<typeof monthAmountsSchema>

/** One dated one-off entry, new (no id) or edited. */
export const spendEntrySchema = z.object({
  id: z.union([z.uuid(), z.null()]),
  spentOn: z.string().trim().refine(isDay, 'Use a real date'),
  category,
  vendor: z.string().trim().min(1, 'Say who was paid').max(MAX_VENDOR, `Keep the vendor under ${MAX_VENDOR} characters`),
  cents: cents.min(1, 'Type an amount above zero'),
  note,
})
export type SpendEntryInput = z.infer<typeof spendEntrySchema>

/** Dollars as typed ("1,250", "$19.99") to cents. Empty is null (nothing entered); anything that is not
 *  an amount is NaN, so a caller can tell "left blank" from "typed something wrong". PURE. */
export function parseDollars(raw: string): number | null {
  const clean = raw.replace(/[$,\s]/g, '')
  if (clean === '') return null
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return Number.NaN
  return Math.round(Number(clean) * 100)
}

/** Read the stored text. A missing row or broken JSON is the defaults; one bad limit drops only that
 *  limit. PURE. */
export function parseBudgetSettings(raw: string | null | undefined): BudgetSettings {
  let doc: Record<string, unknown> = {}
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : null
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) doc = parsed as Record<string, unknown>
  } catch {
    doc = {}
  }
  const limits: Partial<Record<CategoryKey, number>> = {}
  const rawLimits = doc.limits && typeof doc.limits === 'object' ? (doc.limits as Record<string, unknown>) : {}
  for (const key of CATEGORY_KEYS) {
    const one = cents.safeParse(rawLimits[key])
    if (one.success) limits[key] = one.data
  }
  const agreed = cents.safeParse(doc.agreedLimitCents)
  return { limits, agreedLimitCents: agreed.success ? agreed.data : null }
}

/** The settings a validated limits form asks for: a null limit is dropped, not stored. PURE. */
export function settingsFromForm(input: z.infer<typeof budgetSettingsSchema>): BudgetSettings {
  const limits: Partial<Record<CategoryKey, number>> = {}
  for (const key of CATEGORY_KEYS) {
    const v = input.limits[key]
    if (typeof v === 'number') limits[key] = v
  }
  return { limits, agreedLimitCents: input.agreedLimitCents }
}

/** The month's amount for one category, entered by hand. */
export interface MonthAmount {
  month: string
  category: CategoryKey
  cents: number
  note: string
  enteredBy: string | null
  enteredAt: string | null
}

/** One dated one-off spend entry. */
export interface SpendEntry {
  id: string
  /** YYYY-MM-DD. */
  spentOn: string
  category: CategoryKey
  vendor: string
  cents: number
  note: string
  enteredBy: string | null
  enteredAt: string | null
}

type Row = Record<string, unknown>
const text = (v: unknown): string => (typeof v === 'string' ? v : '')
const textOrNull = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null)
const wholeCents = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : null)

/** A stored monthly row, or null when it is not one this code understands (so a bad row is skipped,
 *  never guessed at). PURE. */
export function toMonthAmount(r: Row): MonthAmount | null {
  const amount = wholeCents(r.amount_cents)
  if (!isCategory(r.category) || typeof r.month !== 'string' || !isMonthKey(r.month) || amount === null) return null
  return { month: r.month, category: r.category, cents: amount, note: text(r.note), enteredBy: textOrNull(r.entered_by), enteredAt: textOrNull(r.entered_at) }
}

/** A stored one-off entry, or null when it is not one this code understands. PURE. */
export function toSpendEntry(r: Row): SpendEntry | null {
  const amount = wholeCents(r.amount_cents)
  const spentOn = text(r.spent_on).slice(0, 10)
  if (!isCategory(r.category) || typeof r.id !== 'string' || !isDay(spentOn) || amount === null) return null
  return { id: r.id, spentOn, category: r.category, vendor: text(r.vendor), cents: amount, note: text(r.note), enteredBy: textOrNull(r.updated_by) ?? textOrNull(r.created_by), enteredAt: textOrNull(r.updated_at) ?? textOrNull(r.created_at) }
}

/** True when an entry is above what the COO may spend alone. No agreed limit means nothing is flagged. PURE. */
export function needsBoth(entryCents: number, agreedLimitCents: number | null): boolean {
  return agreedLimitCents !== null && entryCents > agreedLimitCents
}

// ── The clock ───────────────────────────────────────────────────────────────────────────────────

interface MonthClock {
  /** The month `now` is in, YYYY-MM, home time zone. */
  month: string
  /** Today, YYYY-MM-DD, home time zone. */
  today: string
  daysInMonth: number
  /** Days of the month gone so far, counting the part of today that has passed. Never below 1, so the
   *  first hours of a month cannot blow a run rate up. */
  elapsedDays: number
}

/** Where `now` sits in its month, read in the home time zone. PURE. */
export function monthClock(now: Date, timeZone: string = HOME_TZ): MonthClock {
  // en-CA prints YYYY-MM-DD; hourCycle h23 keeps midnight as 00.
  const today = now.toLocaleDateString('en-CA', { timeZone })
  const hour = Number(now.toLocaleTimeString('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' }).slice(0, 2)) || 0
  const [year, month, day] = today.split('-').map(Number)
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return { month: today.slice(0, 7), today, daysInMonth, elapsedDays: Math.max(1, day - 1 + hour / 24) }
}

/** The month the page shows: the one asked for when it is inside the window, else the current one. PURE. */
export function pickMonth(raw: string | null | undefined, months: readonly string[]): string {
  return raw && months.includes(raw) ? raw : months[months.length - 1]
}

/** A live category's month, at today's daily rate. Rounded to the cent. PURE. */
export function projectLive(monthToDateCents: number, clock: Pick<MonthClock, 'elapsedDays' | 'daysInMonth'>): number {
  return Math.round((monthToDateCents / clock.elapsedDays) * clock.daysInMonth)
}

// ── A month, category by category ───────────────────────────────────────────────────────────────

/** What one live source read: cents by month key (a month it has nothing for is a real zero), and how
 *  fresh it is. */
export interface LiveRead {
  byMonth: Record<string, number>
  /** When the newest thing it counted happened, or null when the source does not say. */
  asOf: string | null
}

/** live: read from its source. by_hand: a person entered it. not_entered: by hand, and nothing entered.
 *  unavailable: the read failed and nothing was entered by hand to stand in. */
export type SpendMode = 'live' | 'by_hand' | 'not_entered' | 'unavailable'

export interface CategoryLine {
  key: CategoryKey
  label: string
  vendors: string
  about: string
  mode: SpendMode
  /** Base plus one-off entries. Null when there is no number: never a stand-in zero. */
  spentCents: number | null
  /** The live number or the amount entered by hand, before one-off entries. */
  baseCents: number | null
  entriesCents: number
  entryCount: number
  limitCents: number | null
  /** Limit minus spent. Negative when over. Null without both. */
  leftCents: number | null
  /** Spent as a percent of the limit, rounded down. Above 100 when over. Null without both. */
  percent: number | null
  over: boolean
  /** Where the number comes from, in words. */
  source: string
  /** The live source's newest reading, for a live number. */
  asOf: string | null
  /** Who entered the by-hand amount and when, for a by-hand number. */
  enteredBy: string | null
  enteredAt: string | null
  note: string
  /** True when this is a live category showing a by-hand amount because its read did not answer. */
  liveDown: boolean
  /** The month at today's rate, for a live number in the running month. Otherwise the same as spent. */
  projectedCents: number | null
}

interface HistoryMonth {
  key: string
  label: string
  /** True for the month that is running: its numbers are month to date. */
  toDate: boolean
  byCategory: Record<CategoryKey, number | null>
  /** The sum of what is known. Null when nothing is. */
  totalCents: number | null
  /** The categories with no number that month, by label, so a short total says why it is short. */
  missing: string[]
}

interface BudgetTotals {
  spentCents: number | null
  /** The sum of the category limits. Null when no limit is set. */
  limitCents: number | null
  leftCents: number | null
  percent: number | null
  over: boolean
}

interface Projection {
  /** The whole month at today's rate for the live categories, everything else as entered. */
  cents: number
  /** The categories whose run rate was used, by label. */
  from: string[]
}

export interface BudgetInput {
  now: Date
  /** The month to show, YYYY-MM. Asked for outside the window, it is the current month. */
  month?: string | null
  /** Null when the stored limits could not be read: no limit is then shown, rather than "no limit set". */
  settings: BudgetSettings | null
  /** Null for a live source that did not answer. */
  live: { ai: LiveRead | null; ads: LiveRead | null }
  /** Null when the table could not be read; an empty list when nothing is entered (or it is not there yet). */
  amounts: readonly MonthAmount[] | null
  entries: readonly SpendEntry[] | null
}

export interface BudgetMonth {
  month: string
  monthLabel: string
  currentMonth: string
  isCurrent: boolean
  clock: MonthClock
  lines: CategoryLine[]
  totals: BudgetTotals
  /** Only for the running month, and only when a live category has a number to project from. */
  projection: Projection | null
  history: HistoryMonth[]
  /** The one-off entries dated in the month shown, newest first. */
  entries: SpendEntry[]
  overCategories: string[]
  staleCategories: string[]
}

const sumKnown = (values: readonly (number | null)[]): number | null => {
  const known = values.filter((v): v is number => v !== null)
  return known.length ? known.reduce((a, b) => a + b, 0) : null
}

function lineFor(def: CategoryDef, month: string, input: BudgetInput, clock: MonthClock, running: boolean): CategoryLine {
  const amount = input.amounts?.find((a) => a.month === month && a.category === def.key) ?? null
  const dated = (input.entries ?? []).filter((e) => e.category === def.key && e.spentOn.slice(0, 7) === month)
  const entriesCents = dated.reduce((sum, e) => sum + e.cents, 0)
  const live = def.key === 'ai' ? input.live.ai : def.key === 'ads' ? input.live.ads : undefined
  const storageDown = input.amounts === null

  let mode: SpendMode
  let baseCents: number | null = null
  let source: string
  if (def.live && live) {
    mode = 'live'
    baseCents = live.byMonth[month] ?? 0
    source = def.live
  } else if (amount) {
    mode = 'by_hand'
    baseCents = amount.cents
    source = def.live ? 'Entered by hand, because the live read did not answer' : 'Entered by hand'
  } else if (dated.length > 0) {
    mode = 'by_hand'
    source = 'One-off entries only. No monthly amount is entered'
  } else if (def.live || storageDown) {
    mode = 'unavailable'
    source = def.live ? `${def.live}, which did not answer just now` : 'What was entered by hand could not be read just now'
  } else {
    mode = 'not_entered'
    source = 'Entered by hand. Nothing is entered for this month'
  }

  const spentCents = baseCents === null ? (dated.length > 0 ? entriesCents : null) : baseCents + entriesCents
  const limitCents = input.settings?.limits[def.key] ?? null
  const both = spentCents !== null && limitCents !== null
  return {
    key: def.key,
    label: def.label,
    vendors: def.vendors,
    about: def.about,
    mode,
    spentCents,
    baseCents,
    entriesCents,
    entryCount: dated.length,
    limitCents,
    leftCents: both ? limitCents - spentCents : null,
    percent: both && limitCents > 0 ? Math.floor((spentCents / limitCents) * 100) : null,
    over: both && spentCents > limitCents,
    source,
    asOf: mode === 'live' ? (live?.asOf ?? null) : null,
    enteredBy: mode === 'by_hand' ? (amount?.enteredBy ?? null) : null,
    enteredAt: mode === 'by_hand' ? (amount?.enteredAt ?? null) : null,
    note: amount?.note ?? '',
    liveDown: !!def.live && mode === 'by_hand' && !live,
    projectedCents: mode === 'live' && running && baseCents !== null ? projectLive(baseCents, clock) + entriesCents : spentCents,
  }
}

/** One month of spend against its limits, with the months beside it. PURE. */
export function buildBudget(input: BudgetInput): BudgetMonth {
  const clock = monthClock(input.now)
  const months = lastMonthKeys(input.now, HISTORY_MONTHS, HOME_TZ)
  const month = pickMonth(input.month, months)
  const isCurrent = month === clock.month

  const lines = CATEGORIES.map((def) => lineFor(def, month, input, clock, isCurrent))
  const spentCents = sumKnown(lines.map((l) => l.spentCents))
  const limitCents = sumKnown(lines.map((l) => l.limitCents))
  const both = spentCents !== null && limitCents !== null
  const totals: BudgetTotals = {
    spentCents,
    limitCents,
    leftCents: both ? limitCents - spentCents : null,
    percent: both && limitCents > 0 ? Math.floor((spentCents / limitCents) * 100) : null,
    over: both && spentCents > limitCents,
  }

  const projected = lines.filter((l) => l.mode === 'live')
  const projection: Projection | null =
    isCurrent && projected.length > 0 ? { cents: sumKnown(lines.map((l) => l.projectedCents)) ?? 0, from: projected.map((l) => l.label) } : null

  const history = months.map((key): HistoryMonth => {
    const row = CATEGORIES.map((def) => lineFor(def, key, input, clock, false))
    return {
      key,
      label: monthLabel(key),
      toDate: key === clock.month,
      byCategory: Object.fromEntries(row.map((l) => [l.key, l.spentCents])) as Record<CategoryKey, number | null>,
      totalCents: sumKnown(row.map((l) => l.spentCents)),
      missing: row.filter((l) => l.spentCents === null).map((l) => l.label),
    }
  })

  return {
    month,
    monthLabel: monthLabel(month),
    currentMonth: clock.month,
    isCurrent,
    clock,
    lines,
    totals,
    projection,
    history,
    entries: (input.entries ?? []).filter((e) => e.spentOn.slice(0, 7) === month).sort((a, b) => b.spentOn.localeCompare(a.spentOn) || b.cents - a.cents),
    overCategories: lines.filter((l) => l.over).map((l) => l.label),
    staleCategories: lines.filter((l) => l.mode === 'not_entered').map((l) => l.label),
  }
}

/** This month's net revenue (from Money) minus what was spent. Null when either is not known. PURE. */
export function netAfterSpend(netRevenueCents: number | null, spentCents: number | null): number | null {
  return netRevenueCents === null || spentCents === null ? null : netRevenueCents - spentCents
}

/** Turn Google's rows (a day as YYYYMMDD, a cost in dollars) into cents by month. No rows at all is null:
 *  a property with no Ads link answers nothing, and nothing is not the same as "spent $0". PURE. */
export function adCostByMonth(rows: readonly { date: string; cost: number }[]): LiveRead | null {
  const byMonth: Record<string, number> = {}
  let newest: string | null = null
  for (const r of rows) {
    if (!/^\d{8}$/.test(r.date) || !Number.isFinite(r.cost) || r.cost < 0) continue
    const key = `${r.date.slice(0, 4)}-${r.date.slice(4, 6)}`
    byMonth[key] = (byMonth[key] ?? 0) + r.cost
    if (!newest || r.date > newest) newest = r.date
  }
  if (!newest) return null
  for (const key of Object.keys(byMonth)) byMonth[key] = Math.round(byMonth[key] * 100)
  return { byMonth, asOf: `${newest.slice(0, 4)}-${newest.slice(4, 6)}-${newest.slice(6, 8)}T12:00:00Z` }
}

/** Sum the AI usage ledger (a time and a cost in dollars per call) into cents by month, home time zone.
 *  A row with a cost that is not a number THROWS: a short sum must never pass as the real one. PURE. */
export function aiCostByMonth(rows: readonly { at: string; usd: number }[]): LiveRead {
  const dollars: Record<string, number> = {}
  let newest: string | null = null
  for (const r of rows) {
    const d = new Date(r.at)
    if (!Number.isFinite(d.getTime()) || !Number.isFinite(r.usd) || r.usd < 0) throw new Error('An AI usage row could not be read')
    const key = d.toLocaleDateString('en-CA', { timeZone: HOME_TZ }).slice(0, 7)
    dollars[key] = (dollars[key] ?? 0) + r.usd
    if (!newest || r.at > newest) newest = r.at
  }
  return { byMonth: Object.fromEntries(Object.entries(dollars).map(([k, v]) => [k, Math.round(v * 100)])), asOf: newest }
}
