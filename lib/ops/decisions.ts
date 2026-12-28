// THE DECISION LOG, THE READS AND THE WRITES (LIVE-3746), for /admin/decisions.
//
//   Decisions       ops_decisions, one row each. Read whole (the log is small and a person reads it).
//   Who can sign    The Team today (lib/ops/people.ts). A past signer who has since left still shows
//                   by name.
//   The limit       The agreed spending limit, read through readBudgetSettings() in lib/ops/budget.ts.
//                   Read only: it is set on /admin/budget.
//
// THE TABLE MAY NOT EXIST YET: the page ships before its migration is applied, so a missing table is
// `storage: 'off'` (the three levels still show; logging does not), never a crash. A table that is there
// but cannot be read is `storage: 'error'`. In both cases the summary's numbers are null, never a zero.
//
// THERE IS NO DELETE. reverseDecision() changes only the status and the three reversal columns, so the
// original decision, its date and who made it stay exactly as they were.
//
// Server-only, service-role (the table is service-role only). The page and every action gate on Site
// Admin and up before calling.

import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { monthClock } from './budget-core'
import { readBudgetSettings } from './budget'
import {
  DECISIONS_HREF,
  buildDecisions,
  decisionColumns,
  toDecision,
  type Decision,
  type DecisionFilters,
  type DecisionInput,
  type ReversalInput,
} from './decisions-core'
import { readNames, readOpsPeople, type OpsPerson } from './people'

type Row = Record<string, unknown>
type Res = { data: Row[] | null; error: { message?: string; code?: string } | null }
interface Query extends PromiseLike<Res> {
  select: (cols: string) => Query
  insert: (rows: Row[]) => Query
  update: (row: Row) => Query
  eq: (k: string, v: unknown) => Query
  in: (k: string, v: readonly unknown[]) => Query
  order: (k: string, o: { ascending: boolean }) => Query
  limit: (n: number) => Query
}
type Db = { from: (table: string) => Query }

const TABLE = 'ops_decisions'
const COLS = 'id, title, decision, why, level, area, status, decided_by, decided_on, amount_cents, review_on, links, reversed_on, reversed_by, reversal_note, created_at'
const MAX_ROWS = 1000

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

/** on: the log can be read and written. off: the table is not there yet. error: it could not be read. */
type DecisionsStorage = 'on' | 'off' | 'error'

async function readDecisions(): Promise<{ storage: DecisionsStorage; decisions: Decision[]; db: Db | null }> {
  try {
    const db = createAdminClient() as unknown as Db
    const found = await rows(db.from(TABLE).select(COLS).order('created_at', { ascending: false }).limit(MAX_ROWS))
    return { storage: 'on', decisions: found.map(toDecision).filter((d): d is Decision => d !== null), db }
  } catch (err) {
    if (isMissingTable(err)) return { storage: 'off', decisions: [], db: null }
    console.error('[decisions] the log could not be read:', err instanceof Error ? err.message : err)
    return { storage: 'error', decisions: [], db: null }
  }
}

async function soft<T>(what: string, run: () => Promise<T>): Promise<T | null> {
  try {
    return await run()
  } catch (err) {
    console.error(`[decisions] ${what} unreadable:`, err instanceof Error ? err.message : err)
    return null
  }
}

interface DecisionsView extends ReturnType<typeof buildDecisions> {
  generatedAt: string
  /** Today, YYYY-MM-DD, home time zone. */
  today: string
  storage: DecisionsStorage
  /** Who can be named as having decided. Empty when the Team could not be read. */
  people: OpsPerson[]
  /** Display names by profile id, for everyone named on a decision. */
  names: Record<string, string>
  /** The agreed spending limit from the budget settings. Null when none is agreed or it could not be read. */
  agreedLimitCents: number | null
  /** False when the budget settings could not be read, so the limit is not known either way. */
  limitKnown: boolean
  href: typeof DECISIONS_HREF
}

/** Everything /admin/decisions shows. Server-only; the caller has gated on staff. Never throws. */
export async function loadDecisions(filters?: DecisionFilters, now: Date = new Date()): Promise<DecisionsView> {
  const today = monthClock(now).today
  const [stored, settings] = await Promise.all([readDecisions(), soft('the budget settings', readBudgetSettings)])
  const board = buildDecisions(stored.decisions, today, filters)

  let people: OpsPerson[] = []
  let names: Record<string, string> = {}
  let db: Db | null = stored.db
  try {
    db ??= createAdminClient() as unknown as Db
  } catch {
    db = null
  }
  if (db) {
    const handle = db
    people = (await soft('the Team', () => readOpsPeople(handle))) ?? []
    names = Object.fromEntries(people.map((p) => [p.id, p.name]))
    const others = [...new Set(stored.decisions.flatMap((d) => [...d.decidedBy, d.reversedBy]).filter((id): id is string => !!id && !names[id]))]
    Object.assign(names, (await soft('names', () => readNames(handle, others))) ?? {})
  }

  return {
    ...board,
    generatedAt: now.toISOString(),
    today,
    storage: stored.storage,
    people,
    names,
    agreedLimitCents: settings?.agreedLimitCents ?? null,
    limitKnown: settings !== null,
    href: DECISIONS_HREF,
  }
}

interface DecisionsSummary {
  /** Proposed and not yet decided. */
  waiting: number | null
  /** Of those, level 2 and 3: the ones that need more than one person. */
  waitingLevel2Plus: number | null
  /** Decided in the last 30 days. */
  decided30d: number | null
  /** Decided, with a review-by date that has come. */
  upForReview: number | null
  available: boolean
  href: typeof DECISIONS_HREF
}

/** The numbers a dashboard card needs, and where the full page is. Never throws, never a made-up zero:
 *  before the table exists, or when it cannot be read, every number is null. */
export async function loadDecisionsSummary(now: Date = new Date()): Promise<DecisionsSummary> {
  const none: DecisionsSummary = { waiting: null, waitingLevel2Plus: null, decided30d: null, upForReview: null, available: false, href: DECISIONS_HREF }
  try {
    const stored = await readDecisions()
    if (stored.storage !== 'on') return none
    const { waiting, waitingLevel2Plus, decided30d, upForReview } = buildDecisions(stored.decisions, monthClock(now).today)
    return { waiting, waitingLevel2Plus, decided30d, upForReview, available: true, href: DECISIONS_HREF }
  } catch (err) {
    console.error('[decisions] summary failed:', err instanceof Error ? err.message : err)
    return none
  }
}

// ── The writes ──────────────────────────────────────────────────────────────────────────────────
// Each is called only by a gated server action that has parsed its input with the schemas in
// decisions-core.ts and writes the audit line. Each returns what changed, for that line.

type DecisionWrite<T> = { ok: true; changed: T } | { ok: false; reason: 'off' | 'failed' | 'gone' | 'locked' | 'signer' }

const failed = (what: string, err: unknown): { ok: false; reason: 'off' | 'failed' } => {
  if (isMissingTable(err)) return { ok: false, reason: 'off' }
  console.error(`[decisions] ${what} failed:`, err instanceof Error ? err.message : err)
  return { ok: false, reason: 'failed' }
}

/**
 * SIGNERS ARE REAL PEOPLE ON THE TEAM (SEC-069). The form posts profile ids, and a posted form is not a
 * gate: without this a decision could be recorded as signed by anyone, a member, or an id that is no one.
 * Each signer must be on the Team today (lib/ops/people.ts, the same list the form offers), or already a
 * signer of THIS decision (a past signer who has since left keeps their name on an edit). Reading the Team
 * throws when it fails, so an unreadable Team refuses the save rather than accepting any id.
 */
async function signersAllowed(db: Db, signers: readonly string[], kept: readonly string[]): Promise<boolean> {
  const unknown = signers.filter((id) => !kept.includes(id))
  if (unknown.length === 0) return true
  const team = new Set((await readOpsPeople(db)).map((p) => p.id))
  return unknown.every((id) => team.has(id))
}

/** Add a decision (no id) or change one. A reversed decision is locked: its record stays as it was. */
export async function saveDecision(input: DecisionInput, actorId: string, now: Date = new Date()): Promise<DecisionWrite<{ id: string; before: Row | null; after: Row }>> {
  try {
    const db = createAdminClient() as unknown as Db
    const after = decisionColumns(input)
    const signers = Array.isArray(after.decided_by) ? (after.decided_by as string[]) : []
    if (!input.id) {
      if (!(await signersAllowed(db, signers, []))) return { ok: false, reason: 'signer' }
      const [made] = await rows(db.from(TABLE).insert([{ ...after, created_by: actorId, updated_by: actorId }]).select('id'))
      if (!made?.id) throw new Error('the decision was not written')
      return { ok: true, changed: { id: String(made.id), before: null, after } }
    }
    const [before] = await rows(db.from(TABLE).select(COLS).eq('id', input.id).limit(1))
    if (!before) return { ok: false, reason: 'gone' }
    if (before.status === 'reversed') return { ok: false, reason: 'locked' }
    const kept = Array.isArray(before.decided_by) ? before.decided_by.filter((id): id is string => typeof id === 'string') : []
    if (!(await signersAllowed(db, signers, kept))) return { ok: false, reason: 'signer' }
    // Compare-and-set (SEC-069): a decision reversed between the read above and this write stays locked.
    const changed = await rows(
      db.from(TABLE).update({ ...after, updated_by: actorId, updated_at: now.toISOString() }).eq('id', input.id).in('status', ['proposed', 'decided']).select('id'),
    )
    if (changed.length === 0) return { ok: false, reason: 'locked' }
    return { ok: true, changed: { id: input.id, before, after } }
  } catch (err) {
    return failed('saving a decision', err)
  }
}

/** Reverse a decision that was made. Only the status and the reversal columns change: the original
 *  decision, its date and its signers are kept. Something still proposed, or already reversed, is refused. */
export async function reverseDecision(input: ReversalInput, actorId: string, now: Date = new Date()): Promise<DecisionWrite<{ id: string; before: Row; reversal: Row }>> {
  try {
    const db = createAdminClient() as unknown as Db
    const [before] = await rows(db.from(TABLE).select(COLS).eq('id', input.id).limit(1))
    if (!before) return { ok: false, reason: 'gone' }
    if (before.status !== 'decided') return { ok: false, reason: 'locked' }
    const reversal: Row = { status: 'reversed', reversed_on: input.reversedOn, reversed_by: actorId, reversal_note: input.note }
    const changed = await rows(db.from(TABLE).update({ ...reversal, updated_by: actorId, updated_at: now.toISOString() }).eq('id', input.id).eq('status', 'decided').select('id'))
    // Two staff reversing at once: the second write matches no row, so it reports locked, not a reversal.
    if (changed.length === 0) return { ok: false, reason: 'locked' }
    return { ok: true, changed: { id: input.id, before, reversal } }
  } catch (err) {
    return failed('reversing a decision', err)
  }
}
