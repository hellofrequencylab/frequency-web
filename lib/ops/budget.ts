// BUDGET AND SPEND, THE READS AND THE WRITES (LIVE-3744): what Frequency spends each month, for /admin/budget.
//
// WHERE EACH NUMBER COMES FROM:
//
//   AI                    LIVE. The ai_usage ledger (lib/ai/usage.ts writes it): one row per model call
//                         with its cost in dollars. Paged, because the API caps a read at 1,000 rows; a
//                         read that cannot finish is "not available", never a short sum.
//   Ads                   LIVE. Google Ads cost by day, as Google Analytics reports it, through the same
//                         sign-in Site Watch uses (lib/site-watch/google.ts). No rows at all means no
//                         answer (the Ads link may be off), not "spent $0".
//   Hosting, Database,    BY HAND. No billing read is wired for Vercel, Supabase, Resend, Google Workspace,
//   Email, Payment fees,  Stripe's processing fees or domain renewals, and this change adds none. A person
//   Tools, Other          enters the month's amount (ops_budget_months) and dated one-off entries
//                         (ops_budget_entries).
//   Emails sent           LIVE, shown beside Email: the `sent` rows in email_events for the month. A count,
//                         not a cost: email is billed by plan.
//   Limits                One platform_settings row, `ops_budget`: a monthly limit per category and the
//                         agreed spending limit for the COO's own decisions.
//   Net after spend       This month's net revenue from loadMoneySummary() minus what is recorded as spent.
//
// FAIL-SOFT, per source: each read fails on its own and its category then says "not available". THE TABLES
// MAY NOT EXIST YET: the page ships before its migration is applied, so a missing table is `storage: 'off'`
// (the live categories and the limits still show; entering spend does not), never a crash.
//
// Server-only, service-role (platform_settings and both tables are service-role only; ai_usage and
// email_events span every Space). The page and every action gate on staff before calling.

import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { readAdCostByDay } from '@/lib/site-watch/google'
import { HOME_TZ } from '@/lib/time/home-zone'
import { zonedWallClockToInstant } from '@/lib/time/zone'
import { lastMonthKeys } from './money-core'
import { loadMoneySummary } from './money'
import { requestNow } from './request-now'
import {
  BUDGET_HREF,
  BUDGET_SETTINGS_KEY,
  HISTORY_MONTHS,
  adCostByMonth,
  aiCostByMonth,
  buildBudget,
  monthClock,
  netAfterSpend,
  parseBudgetSettings,
  toMonthAmount,
  toSpendEntry,
  type BudgetMonth,
  type BudgetSettings,
  type LiveRead,
  type MonthAmount,
  type MonthAmountsInput,
  type SpendEntry,
  type SpendEntryInput,
} from './budget-core'

type Row = Record<string, unknown>
type Res = { data: Row[] | null; error: { message?: string; code?: string } | null; count?: number | null }
interface Query extends PromiseLike<Res> {
  select: (cols: string, opts?: { count: 'exact'; head: boolean }) => Query
  insert: (rows: Row[]) => Query
  update: (row: Row) => Query
  upsert: (rows: Row[], opts?: { onConflict: string }) => Query
  delete: () => Query
  eq: (k: string, v: unknown) => Query
  in: (k: string, v: readonly string[]) => Query
  gte: (k: string, v: string) => Query
  lt: (k: string, v: string) => Query
  order: (k: string, o: { ascending: boolean }) => Query
  range: (from: number, to: number) => Query
  limit: (n: number) => Query
}
type Db = { from: (table: string) => Query }

const AI_PAGE = 1000
/** 60,000 model calls in six months. Past that the read stops and says so, rather than run forever. */
const AI_MAX_PAGES = 60
const ENTRY_LIMIT = 2000

const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null)

/** Rows of a read, or a throw: Supabase answers a failed read with `error`, not an exception. */
async function rows(q: Query): Promise<Row[]> {
  const { data, error } = await q
  if (error) throw Object.assign(new Error(error.message ?? 'read failed'), { code: error.code })
  return data ?? []
}

/** Postgres and the API's own codes for "this table does not exist". */
const isMissingTable = (err: unknown): boolean => {
  const code = (err as { code?: string } | null)?.code
  const message = err instanceof Error ? err.message : ''
  return code === '42P01' || code === 'PGRST205' || /could not find the table|relation .* does not exist/i.test(message)
}

/** The instant a month starts in the home time zone. */
function monthStart(key: string): Date {
  return zonedWallClockToInstant(Number(key.slice(0, 4)), Number(key.slice(5, 7)), 1, 0, 0, 0, HOME_TZ)
}

/** The month after a YYYY-MM key. */
function nextMonth(key: string): string {
  const year = Number(key.slice(0, 4))
  const month = Number(key.slice(5, 7))
  return month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, '0')}`
}

// ── The reads ───────────────────────────────────────────────────────────────────────────────────

/** What is stored under `ops_budget`. A missing row is the defaults; a failed read THROWS, so a caller
 *  can tell "no limits set" from "could not read". */
export async function readBudgetSettings(): Promise<BudgetSettings> {
  const { data, error } = await createAdminClient().from('platform_settings').select('value').eq('key', BUDGET_SETTINGS_KEY).maybeSingle()
  if (error) throw new Error('The budget limits could not be read')
  return parseBudgetSettings((data?.value as string | undefined) ?? null)
}

async function readAi(db: Db, sinceIso: string): Promise<LiveRead> {
  const all: { at: string; usd: number }[] = []
  for (let page = 0; ; page++) {
    if (page >= AI_MAX_PAGES) throw new Error('the AI usage ledger is longer than this page reads')
    const batch = await rows(db.from('ai_usage').select('created_at, cost_usd').gte('created_at', sinceIso).order('created_at', { ascending: true }).range(page * AI_PAGE, (page + 1) * AI_PAGE - 1))
    for (const r of batch) all.push({ at: String(r.created_at), usd: Number(r.cost_usd) })
    if (batch.length < AI_PAGE) break
  }
  return aiCostByMonth(all)
}

async function readAds(firstDay: string): Promise<LiveRead> {
  const read = adCostByMonth(await readAdCostByDay(firstDay))
  if (!read) throw new Error('Google Analytics reported no ad cost at all (the Ads link may be off)')
  return read
}

async function countSent(db: Db, month: string): Promise<number> {
  const { count, error } = await db.from('email_events').select('id', { count: 'exact', head: true }).eq('event_type', 'sent').gte('created_at', monthStart(month).toISOString()).lt('created_at', monthStart(nextMonth(month)).toISOString())
  if (error || typeof count !== 'number') throw new Error(error?.message ?? 'count failed')
  return count
}

/** on: spend can be read and entered. off: the tables are not there yet. error: they could not be read. */
type BudgetStorage = 'on' | 'off' | 'error'

interface Stored {
  storage: BudgetStorage
  amounts: MonthAmount[] | null
  entries: SpendEntry[] | null
}

async function readStored(db: Db, months: readonly string[]): Promise<Stored> {
  try {
    const [amounts, entries] = await Promise.all([
      rows(db.from('ops_budget_months').select('month, category, amount_cents, note, entered_by, entered_at').in('month', months).limit(ENTRY_LIMIT)),
      rows(db.from('ops_budget_entries').select('id, spent_on, category, vendor, amount_cents, note, created_by, created_at, updated_by, updated_at').gte('spent_on', `${months[0]}-01`).order('spent_on', { ascending: false }).limit(ENTRY_LIMIT)),
    ])
    return {
      storage: 'on',
      amounts: amounts.map(toMonthAmount).filter((a): a is MonthAmount => a !== null),
      entries: entries.map(toSpendEntry).filter((e): e is SpendEntry => e !== null),
    }
  } catch (err) {
    // Not there yet: nothing has been entered, which is a true empty list. Unreadable: not known.
    if (isMissingTable(err)) return { storage: 'off', amounts: [], entries: [] }
    console.error('[budget] entered spend could not be read:', err instanceof Error ? err.message : err)
    return { storage: 'error', amounts: null, entries: null }
  }
}

async function readNames(db: Db, ids: readonly string[]): Promise<Record<string, string>> {
  if (ids.length === 0) return {}
  const people = await rows(db.from('profiles').select('id, display_name, handle').in('id', ids).limit(200))
  return Object.fromEntries(people.map((p) => [String(p.id), str(p.display_name) ?? (str(p.handle) ? `@${p.handle}` : 'A teammate')]))
}

// ── The page ────────────────────────────────────────────────────────────────────────────────────

interface BudgetView extends BudgetMonth {
  generatedAt: string
  /** False when not one category has a number and no limit is set: show "not available". */
  available: boolean
  storage: BudgetStorage
  /** What is stored, or null when it could not be read (the limits form is then hidden). */
  settings: BudgetSettings | null
  /** Emails sent in the month shown. Null when the count could not be read. */
  emailsSent: number | null
  /** This month's net revenue, from Money. Null when Money is not available or a past month is shown. */
  netRevenueCents: number | null
  /** True when Money said its number may be short. */
  netRevenuePartial: boolean
  /** Net revenue minus spend recorded so far. Null without both. */
  netAfterSpendCents: number | null
  /** Display names for whoever entered a number, by profile id. */
  names: Record<string, string>
  /** Plain words for each source that did not answer. */
  missing: string[]
  href: typeof BUDGET_HREF
}

async function soft<T>(what: string, missing: string[], run: () => Promise<T>): Promise<T | null> {
  try {
    return await run()
  } catch (err) {
    console.error(`[budget] ${what} unreadable:`, err instanceof Error ? err.message : err)
    missing.push(what)
    return null
  }
}

/** Everything /admin/budget shows for one month. Server-only; the caller has gated on staff. Never throws. */
export async function loadBudget(monthRaw?: string | null, now: Date = requestNow()): Promise<BudgetView> {
  const months = lastMonthKeys(now, HISTORY_MONTHS, HOME_TZ)
  const missing: string[] = []
  let db: Db | null = null
  try {
    db = createAdminClient() as unknown as Db
  } catch {
    missing.push('The database')
  }
  const since = monthStart(months[0]).toISOString()

  const [settings, stored, ai, ads] = await Promise.all([
    soft('The budget limits', missing, readBudgetSettings),
    db ? readStored(db, months) : Promise.resolve<Stored>({ storage: 'error', amounts: null, entries: null }),
    db ? soft('AI usage', missing, () => readAi(db, since)) : Promise.resolve(null),
    soft('Google Ads cost', missing, () => readAds(`${months[0]}-01`)),
  ])
  if (stored.storage === 'error') missing.push('What was entered by hand')

  const built = buildBudget({ now, month: monthRaw, settings, live: { ai, ads }, amounts: stored.amounts, entries: stored.entries })

  const who = [...new Set([...built.lines.map((l) => l.enteredBy), ...built.entries.map((e) => e.enteredBy)].filter((id): id is string => !!id))]
  const [emailsSent, money, names] = await Promise.all([
    db ? soft('Emails sent', missing, () => countSent(db, built.month)) : Promise.resolve(null),
    built.isCurrent ? loadMoneySummary(now) : Promise.resolve(null),
    db ? soft('Names', [], () => readNames(db, who)) : Promise.resolve(null),
  ])
  const netRevenueCents = money?.available ? money.netThisMonthCents : null
  if (built.isCurrent && netRevenueCents === null) missing.push('Money')

  return {
    ...built,
    generatedAt: now.toISOString(),
    available: built.totals.spentCents !== null || built.totals.limitCents !== null,
    storage: stored.storage,
    settings,
    emailsSent,
    netRevenueCents,
    netRevenuePartial: money?.available === true && money.partial,
    netAfterSpendCents: netAfterSpend(netRevenueCents, built.totals.spentCents),
    names: names ?? {},
    missing,
    href: BUDGET_HREF,
  }
}

interface BudgetSummary {
  /** The month that is running, YYYY-MM. */
  month: string
  /** Spent so far this month across the categories that have a number. Null when none has. */
  spentCents: number | null
  /** The sum of the category limits. Null when no limit is set. */
  limitCents: number | null
  leftCents: number | null
  /** Categories over their limit, by label. */
  overCategories: string[]
  /** Categories entered by hand with nothing entered for this month, by label. */
  staleCategories: string[]
  available: boolean
  href: typeof BUDGET_HREF
}

/** The numbers a dashboard card needs, and where the full page is. Never throws, never a made-up zero. */
export async function loadBudgetSummary(now: Date = requestNow()): Promise<BudgetSummary> {
  try {
    const view = await loadBudget(null, now)
    return {
      month: view.month,
      spentCents: view.totals.spentCents,
      limitCents: view.totals.limitCents,
      leftCents: view.totals.leftCents,
      overCategories: view.overCategories,
      // With the stored spend unreadable nothing can be called stale: it may well be entered.
      staleCategories: view.storage === 'error' ? [] : view.staleCategories,
      available: view.available,
      href: BUDGET_HREF,
    }
  } catch (err) {
    console.error('[budget] summary failed:', err instanceof Error ? err.message : err)
    return { month: monthClock(now).month, spentCents: null, limitCents: null, leftCents: null, overCategories: [], staleCategories: [], available: false, href: BUDGET_HREF }
  }
}

// ── The writes ──────────────────────────────────────────────────────────────────────────────────
// Each is called only by a gated server action that has parsed its input with the schemas in
// budget-core.ts and writes the audit line. Each returns what changed, for that line.

/** Replace the limits and the agreed spending limit. Throws on a failed read or write, so a save never
 *  overwrites settings it could not read. */
export async function saveBudgetSettings(next: BudgetSettings, changedBy: string | null): Promise<{ before: BudgetSettings; after: BudgetSettings }> {
  const before = await readBudgetSettings()
  const { error } = await createAdminClient()
    .from('platform_settings')
    .upsert({ key: BUDGET_SETTINGS_KEY, value: JSON.stringify(next), updated_at: new Date().toISOString(), updated_by: changedBy })
  if (error) throw new Error('The budget limits could not be saved')
  return { before, after: next }
}

type BudgetWrite<T> = { ok: true; changed: T } | { ok: false; reason: 'off' | 'failed' | 'gone' }

const failed = (what: string, err: unknown): { ok: false; reason: 'off' | 'failed' } => {
  if (isMissingTable(err)) return { ok: false, reason: 'off' }
  console.error(`[budget] ${what} failed:`, err instanceof Error ? err.message : err)
  return { ok: false, reason: 'failed' }
}

/** Set, change or clear the by-hand amounts for one month. An amount of null clears that category; a
 *  category not sent is left alone. Only a month inside the six on the page can be written. */
export async function saveMonthAmounts(input: MonthAmountsInput, actorId: string, now: Date = new Date()): Promise<BudgetWrite<{ month: string; set: Row[]; cleared: string[] }>> {
  if (!lastMonthKeys(now, HISTORY_MONTHS, HOME_TZ).includes(input.month)) return { ok: false, reason: 'failed' }
  try {
    const db = createAdminClient() as unknown as Db
    const set = input.amounts.filter((a) => a.cents !== null).map((a) => ({ month: input.month, category: a.category, amount_cents: a.cents, note: a.note || null, entered_by: actorId, entered_at: now.toISOString() }))
    const cleared = input.amounts.filter((a) => a.cents === null).map((a) => a.category)
    if (set.length) await rows(db.from('ops_budget_months').upsert(set, { onConflict: 'month,category' }).select('month'))
    if (cleared.length) await rows(db.from('ops_budget_months').delete().eq('month', input.month).in('category', cleared).select('month'))
    return { ok: true, changed: { month: input.month, set, cleared } }
  } catch (err) {
    return failed('saving monthly amounts', err)
  }
}

/** Add a one-off entry (no id) or change one. */
export async function saveSpendEntry(input: SpendEntryInput, actorId: string, now: Date = new Date()): Promise<BudgetWrite<{ id: string; before: Row | null; after: Row }>> {
  try {
    const db = createAdminClient() as unknown as Db
    const fields: Row = { spent_on: input.spentOn, category: input.category, vendor: input.vendor, amount_cents: input.cents, note: input.note || null }
    if (!input.id) {
      const [made] = await rows(db.from('ops_budget_entries').insert([{ ...fields, created_by: actorId }]).select('id'))
      if (!made?.id) throw new Error('the entry was not written')
      return { ok: true, changed: { id: String(made.id), before: null, after: fields } }
    }
    const [before] = await rows(db.from('ops_budget_entries').select('spent_on, category, vendor, amount_cents, note').eq('id', input.id).limit(1))
    if (!before) return { ok: false, reason: 'gone' }
    await rows(db.from('ops_budget_entries').update({ ...fields, updated_by: actorId, updated_at: now.toISOString() }).eq('id', input.id).select('id'))
    return { ok: true, changed: { id: input.id, before, after: fields } }
  } catch (err) {
    return failed('saving a spend entry', err)
  }
}

/** Delete a one-off entry. What it held is returned, so the audit log keeps it. */
export async function deleteSpendEntry(id: string): Promise<BudgetWrite<{ id: string; before: Row }>> {
  try {
    const db = createAdminClient() as unknown as Db
    const [before] = await rows(db.from('ops_budget_entries').delete().eq('id', id).select('spent_on, category, vendor, amount_cents, note'))
    if (!before) return { ok: false, reason: 'gone' }
    return { ok: true, changed: { id, before } }
  } catch (err) {
    return failed('deleting a spend entry', err)
  }
}
