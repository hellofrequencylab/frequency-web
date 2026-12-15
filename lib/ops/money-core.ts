// THE MONEY VIEW, THE MATH (LIVE-3740). Pure and framework-free: the loader (./money.ts) reads the
// rows, this decides what they add up to. Every function here is tested in money-core.test.ts.
//
// Three ideas the page is built on:
//   1. PLATFORM REVENUE is what Frequency itself earns: plans, its own courses, domains, and the fee it
//      keeps on a Space's sale. The rest of a Space's sale is the Space's money and is never added in.
//   2. MRR counts what recurs. A paid Founding Year is cash up front for one year, so it is counted at
//      its price divided by twelve and always shown apart from what a subscription bills.
//   3. A seat that is free today (a trial, a Founding Business monthly seat that first charges on
//      February 1) is never MRR. It is listed as money due to start.

import { HOME_TZ } from '@/lib/time/home-zone'

const HOME_MONEY_TZ = HOME_TZ

/** The year one target the goals page reads: $20,000 of monthly recurring revenue. */
export const MRR_TARGET_CENTS = 2_000_000

/** Below this many paying accounts a churn percentage says nothing (one cancellation swings it by 5 points or more). */
export const MIN_CHURN_BASE = 20

const DAY_MS = 86_400_000

// ── Revenue by month ────────────────────────────────────────────────────────────────────────────

type MoneyKind = 'plans' | 'courses' | 'domains' | 'fees' | 'other'

export const MONEY_KINDS: readonly MoneyKind[] = ['plans', 'courses', 'fees', 'domains', 'other']

export const MONEY_KIND_LABEL: Record<MoneyKind, string> = {
  plans: 'Plans',
  courses: 'Courses',
  fees: 'Fees on Space sales',
  domains: 'Domains',
  other: 'Other',
}

/** One payment Frequency received, or one fee it kept. `cents` is what Frequency earned, never the
 *  whole of a Space's sale. */
export interface MoneyEntry {
  id: string
  /** When the money was received (ISO). */
  at: string
  kind: MoneyKind
  cents: number
  method: 'card' | 'cash'
  /** When it was given back, if it was (ISO), and how much (defaults to all of it). */
  refundedAt?: string | null
  refundCents?: number | null
  label?: string
}

/** A refund known only by its date and amount (a Stripe refund with no sale row of ours behind it). */
export interface MoneyRefund {
  at: string
  cents: number
}

export interface MonthRow {
  /** YYYY-MM, in the home time zone. */
  key: string
  /** "Dec 2026". */
  label: string
  byKind: Record<MoneyKind, number>
  grossCents: number
  /** The part of gross that was paid outside Stripe (cash, a check). */
  cashCents: number
  refundsCents: number
  netCents: number
  /** True for the month `now` falls in: the row is month to date. */
  toDate: boolean
}

/** The YYYY-MM a moment falls in, read in the home time zone. PURE. */
export function monthKey(iso: string | number | Date, timeZone: string = HOME_MONEY_TZ): string | null {
  const d = new Date(iso)
  if (!Number.isFinite(d.getTime())) return null
  // en-CA prints YYYY-MM-DD.
  return d.toLocaleDateString('en-CA', { timeZone }).slice(0, 7)
}

/** The last `count` month keys ending with the month `now` is in, oldest first. PURE. */
export function lastMonthKeys(now: Date, count = 12, timeZone: string = HOME_MONEY_TZ): string[] {
  const current = monthKey(now, timeZone) ?? '1970-01'
  let year = Number(current.slice(0, 4))
  let month = Number(current.slice(5, 7))
  const keys: string[] = []
  for (let i = 0; i < count; i++) {
    keys.unshift(`${year}-${String(month).padStart(2, '0')}`)
    month -= 1
    if (month === 0) {
      month = 12
      year -= 1
    }
  }
  return keys
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "2026-12" -> "Dec 2026". PURE. */
export function monthLabel(key: string): string {
  const name = MONTH_NAMES[Number(key.slice(5, 7)) - 1]
  return name ? `${name} ${key.slice(0, 4)}` : key
}

/** The first instant (UTC) that could fall inside the oldest month of the window, with a day of slack
 *  for the time zone. The loader uses it as its "since". PURE. */
export function windowStartIso(now: Date, count = 12, timeZone: string = HOME_MONEY_TZ): string {
  const oldest = lastMonthKeys(now, count, timeZone)[0]
  return new Date(Date.parse(`${oldest}-01T00:00:00Z`) - DAY_MS).toISOString()
}

const emptyKinds = (): Record<MoneyKind, number> => ({ plans: 0, courses: 0, fees: 0, domains: 0, other: 0 })

/**
 * Gross, refunds and net for each of the last `count` months. A payment counts in the month it was
 * received; a refund counts in the month it was given back (so a December refund of a September sale
 * lowers December, and September still shows what came in). Entries outside the window are ignored,
 * and so is anything with a non-positive or unreadable amount. PURE.
 */
export function revenueByMonth(
  entries: readonly MoneyEntry[],
  refunds: readonly MoneyRefund[],
  now: Date,
  count = 12,
  timeZone: string = HOME_MONEY_TZ,
): MonthRow[] {
  const keys = lastMonthKeys(now, count, timeZone)
  const current = keys[keys.length - 1]
  const rows = new Map<string, MonthRow>(
    keys.map((key) => [key, { key, label: monthLabel(key), byKind: emptyKinds(), grossCents: 0, cashCents: 0, refundsCents: 0, netCents: 0, toDate: key === current }]),
  )
  const good = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0
  for (const e of entries) {
    if (!good(e.cents)) continue
    const row = rows.get(monthKey(e.at, timeZone) ?? '')
    if (row) {
      row.byKind[e.kind] += e.cents
      row.grossCents += e.cents
      if (e.method === 'cash') row.cashCents += e.cents
    }
    if (e.refundedAt) {
      const back = good(e.refundCents) ? Math.min(e.refundCents, e.cents) : e.cents
      const refundRow = rows.get(monthKey(e.refundedAt, timeZone) ?? '')
      if (refundRow) refundRow.refundsCents += back
    }
  }
  for (const r of refunds) {
    if (!good(r.cents)) continue
    const row = rows.get(monthKey(r.at, timeZone) ?? '')
    if (row) row.refundsCents += r.cents
  }
  for (const row of rows.values()) row.netCents = row.grossCents - row.refundsCents
  return keys.map((k) => rows.get(k)!)
}

/** Sum a set of month rows into one totals row. PURE. */
export function totalMonths(rows: readonly MonthRow[]): Omit<MonthRow, 'key' | 'label' | 'toDate'> {
  const out = { byKind: emptyKinds(), grossCents: 0, cashCents: 0, refundsCents: 0, netCents: 0 }
  for (const r of rows) {
    for (const k of MONEY_KINDS) out.byKind[k] += r.byKind[k]
    out.grossCents += r.grossCents
    out.cashCents += r.cashCents
    out.refundsCents += r.refundsCents
    out.netCents += r.netCents
  }
  return out
}

// ── Who pays, and MRR ───────────────────────────────────────────────────────────────────────────

/** How an account pays. `founding_year` is a year paid up front; `agreement` is a hand-recorded deal
 *  (cash, a check); `subscription` is billed by Stripe. */
export type PayerBasis = 'subscription' | 'founding_year' | 'agreement'

/** `paying` and `past_due` count toward MRR. `trial` and `founding_month` are $0 today. */
type PayerState = 'paying' | 'past_due' | 'trial' | 'founding_month'

export interface PayerLine {
  /** One per account: `space:<id>` or `member:<id>`. */
  key: string
  name: string
  href: string | null
  /** The plan in words: "Business", "Collective", "Crew". */
  plan: string
  basis: PayerBasis
  state: PayerState
  /** What this account is worth per month, or null when the amount is not known. */
  monthlyCents: number | null
  /** Cash received up front (a Founding Year). */
  upFrontCents?: number
  method: 'card' | 'cash'
  /** When a $0 seat starts paying (ISO), when known. */
  startsAt?: string | null
}

const BASIS_RANK: Record<PayerBasis, number> = { founding_year: 0, subscription: 1, agreement: 2 }

/** One line per account. A paid Founding Year beats the subscription Stripe holds behind it (that
 *  subscription only exists to renew the year), and either beats a hand-recorded agreement. PURE. */
export function dedupePayers(lines: readonly PayerLine[]): PayerLine[] {
  const best = new Map<string, PayerLine>()
  for (const line of lines) {
    const seen = best.get(line.key)
    if (!seen || BASIS_RANK[line.basis] < BASIS_RANK[seen.basis]) best.set(line.key, line)
  }
  return [...best.values()]
}

interface PlanMrr {
  plan: string
  basis: PayerBasis
  count: number
  monthlyCents: number
}

export interface MrrSummary {
  /** Everything that recurs today, per month: billed plus prepaid Founding Years at one twelfth. */
  mrrCents: number
  /** The part a subscription or an agreement bills. */
  billedCents: number
  /** The part that is Founding Years, at their price divided by twelve. */
  prepaidCents: number
  /** The cash those Founding Years brought in up front. */
  prepaidUpFrontCents: number
  prepaidCount: number
  byPlan: PlanMrr[]
  /** Accounts that pay today (paying or past due). */
  payingCount: number
  pastDueCount: number
  trials: { count: number; monthlyCents: number }
  /** Founding Business monthly seats: $0 now, first charge on February 1. */
  foundingMonth: { count: number; monthlyCents: number }
  /** Paying accounts whose amount could not be read. When above zero, mrrCents is a floor. */
  unknownAmounts: number
}

/** Add the payer lines up. Give it deduped lines. PURE. */
export function summarizeMrr(lines: readonly PayerLine[]): MrrSummary {
  const out: MrrSummary = {
    mrrCents: 0,
    billedCents: 0,
    prepaidCents: 0,
    prepaidUpFrontCents: 0,
    prepaidCount: 0,
    byPlan: [],
    payingCount: 0,
    pastDueCount: 0,
    trials: { count: 0, monthlyCents: 0 },
    foundingMonth: { count: 0, monthlyCents: 0 },
    unknownAmounts: 0,
  }
  const plans = new Map<string, PlanMrr>()
  for (const line of lines) {
    const monthly = typeof line.monthlyCents === 'number' && Number.isFinite(line.monthlyCents) ? Math.max(0, line.monthlyCents) : null
    if (line.state === 'trial') {
      out.trials.count += 1
      out.trials.monthlyCents += monthly ?? 0
      continue
    }
    if (line.state === 'founding_month') {
      out.foundingMonth.count += 1
      out.foundingMonth.monthlyCents += monthly ?? 0
      continue
    }
    out.payingCount += 1
    if (line.state === 'past_due') out.pastDueCount += 1
    if (monthly === null) out.unknownAmounts += 1
    const cents = monthly ?? 0
    out.mrrCents += cents
    if (line.basis === 'founding_year') {
      out.prepaidCents += cents
      out.prepaidCount += 1
      out.prepaidUpFrontCents += Math.max(0, line.upFrontCents ?? 0)
    } else {
      out.billedCents += cents
    }
    const id = `${line.plan}\u0000${line.basis}`
    const row = plans.get(id) ?? { plan: line.plan, basis: line.basis, count: 0, monthlyCents: 0 }
    row.count += 1
    row.monthlyCents += cents
    plans.set(id, row)
  }
  out.byPlan = [...plans.values()].sort((a, b) => b.monthlyCents - a.monthlyCents || b.count - a.count || a.plan.localeCompare(b.plan))
  return out
}

/** A Founding Year, per month: its price over the twelve months it covers, to the cent. PURE. */
export function foundingYearMonthlyCents(paidCents: number): number {
  return Number.isFinite(paidCents) && paidCents > 0 ? Math.round(paidCents / 12) : 0
}

/** How far MRR is toward the target, 0 to 100, one decimal. PURE. */
export function targetPercent(mrrCents: number, targetCents: number = MRR_TARGET_CENTS): number {
  if (!(targetCents > 0) || !(mrrCents > 0)) return 0
  return Math.min(100, Math.round((mrrCents / targetCents) * 1000) / 10)
}

// ── Stripe shapes (read loosely: the SDK ships no types, see lib/billing/stripe.ts) ─────────────

type Loose = Record<string, unknown>
const obj = (v: unknown): Loose => (v && typeof v === 'object' ? (v as Loose) : {})
const finite = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

/** What one Stripe subscription bills per month, before coupons: every item's unit price times its
 *  quantity, a yearly price divided by twelve. Null when any item has no flat unit price. PURE. */
export function subscriptionMonthlyCents(sub: unknown): number | null {
  const items = obj(obj(sub).items).data
  if (!Array.isArray(items) || items.length === 0) return null
  let total = 0
  for (const raw of items) {
    const item = obj(raw)
    const price = obj(item.price)
    const unit = finite(price.unit_amount)
    const recurring = obj(price.recurring)
    const every = finite(recurring.interval_count) ?? 1
    const qty = finite(item.quantity) ?? 1
    if (unit === null || every <= 0) return null
    const perMonth =
      recurring.interval === 'year' ? 1 / (12 * every)
      : recurring.interval === 'month' ? 1 / every
      : recurring.interval === 'week' ? 52 / (12 * every)
      : recurring.interval === 'day' ? 365 / (12 * every)
      : null
    if (perMonth === null) return null
    total += unit * qty * perMonth
  }
  return Math.round(total)
}

/** Whose subscription is it? `space_plan` is a Space paying Frequency; `space_membership` is a member
 *  paying a Space (not ours); no kind at all is a member's own Crew membership. PURE. */
export function subscriptionOwner(sub: unknown): 'space_plan' | 'space_membership' | 'member' {
  const kind = obj(obj(sub).metadata).kind
  if (kind === 'space_plan' || kind === 'space_membership') return kind
  return 'member'
}

/** One paid Stripe invoice as revenue: the whole amount for a plan or a Crew membership, only the fee
 *  Frequency kept when the invoice is a member paying a Space. Null when nothing was paid. PURE. */
export function invoiceEntry(invoice: unknown): MoneyEntry | null {
  const inv = obj(invoice)
  const paid = finite(inv.amount_paid)
  if (!paid || paid <= 0 || typeof inv.id !== 'string') return null
  const paidAt = finite(obj(inv.status_transitions).paid_at) ?? finite(inv.created)
  if (paidAt === null) return null
  const details = obj(obj(inv.parent).subscription_details)
  const kind = obj(details.metadata).kind
  const at = new Date(paidAt * 1000).toISOString()
  if (kind === 'space_membership') {
    const fee = finite(inv.application_fee_amount) ?? 0
    return fee > 0 ? { id: `invoice:${inv.id}`, at, kind: 'fees', cents: fee, method: 'card', label: 'Fee on a Space membership' } : null
  }
  return { id: `invoice:${inv.id}`, at, kind: 'plans', cents: paid, method: 'card', label: kind === 'space_plan' ? 'Space plan' : 'Membership' }
}

// ── Hand-recorded agreements ────────────────────────────────────────────────────────────────────

/** The dates a hand-recorded agreement was paid on. The table keeps only when it started and how far
 *  it is paid through, so each whole interval between the two is one payment, dated at its start.
 *  PURE. Dates are YYYY-MM-DD. */
export function agreementPaymentDates(startedAt: string, paidThrough: string, interval: string): string[] {
  const start = Date.parse(`${startedAt}T12:00:00Z`)
  const end = Date.parse(`${paidThrough}T12:00:00Z`)
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return []
  const step = interval === 'year' ? 12 : interval === 'month' ? 1 : 0
  if (!step) return []
  const out: string[] = []
  const first = new Date(start)
  for (let i = 0; i < 240; i++) {
    const at = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + i * step, first.getUTCDate(), 12))
    if (at.getTime() >= end) break
    out.push(at.toISOString())
  }
  return out
}

// ── Churn ───────────────────────────────────────────────────────────────────────────────────────

export interface ChurnEvent {
  /** The same key a PayerLine carries, so someone who came back is not counted as gone. */
  key: string
  name: string
  href: string | null
  plan: string
  /** When they stopped (ISO). */
  at: string
  /** cancelled = they ended it; lapsed = it ended or was taken away; overdue = a hand-recorded agreement ran out. */
  reason: 'cancelled' | 'lapsed' | 'overdue'
}

type ChurnRate =
  | { kind: 'rate'; percent: number; base: number }
  | { kind: 'too_small'; base: number }

export interface ChurnSummary {
  last30: ChurnEvent[]
  last90: ChurnEvent[]
  rate30: ChurnRate
}

/**
 * Who stopped paying in the last 30 and 90 days, newest first, one row per account, leaving out anyone
 * who pays again today. The 30 day rate is those who stopped over those who were paying when the 30
 * days began (today's payers plus the ones who left). Under MIN_CHURN_BASE payers it gives the count
 * and no percentage: one cancellation out of four is not "25% churn" in any useful sense. PURE.
 */
export function summarizeChurn(events: readonly ChurnEvent[], payingKeys: ReadonlySet<string>, now: Date): ChurnSummary {
  const latest = new Map<string, ChurnEvent>()
  for (const e of events) {
    const t = Date.parse(e.at)
    if (!Number.isFinite(t) || t > now.getTime() || payingKeys.has(e.key)) continue
    const seen = latest.get(e.key)
    if (!seen || Date.parse(seen.at) < t) latest.set(e.key, e)
  }
  const within = (days: number) =>
    [...latest.values()].filter((e) => now.getTime() - Date.parse(e.at) <= days * DAY_MS).sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
  const last30 = within(30)
  const base = payingKeys.size + last30.length
  const rate30: ChurnRate =
    base < MIN_CHURN_BASE ? { kind: 'too_small', base } : { kind: 'rate', percent: Math.round((last30.length / base) * 1000) / 10, base }
  return { last30, last90: within(90), rate30 }
}

// ── Money, in words ─────────────────────────────────────────────────────────────────────────────

/** $1,234 or $36.75: whole dollars lose the cents. PURE. */
export function dollars(cents: number): string {
  const safe = Number.isFinite(cents) ? cents : 0
  return (safe / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: safe % 100 === 0 ? 0 : 2, maximumFractionDigits: 2 })
}

/** $159 for 15,924 cents: rounded to the dollar for a stat tile's big number, which is too narrow for cents
 *  (the tile's numeral breaks mid-figure, "$159.2" over "4"). The exact figure stays in the tables. PURE. */
export function tileDollars(cents: number): string {
  const safe = Number.isFinite(cents) ? cents : 0
  return dollars(Math.round(safe / 100) * 100)
}
