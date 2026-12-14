// GOALS, THE READS (LIVE-3741): the six year-one outcomes as live numbers for /admin/goals.
//
// WHERE EACH NUMBER COMES FROM:
//
//   Paid Founding Members        lib/ops/money.ts: the Spaces holding a paid Founding Year today, card or
//                                cash (the same lines Money counts as prepaid).
//   Monthly recurring revenue    lib/ops/money.ts, the same read.
//   Outside hosts, weekly RSVPs  lib/ops/host-health.ts loadHostHealthSummary().
//   Grant or sponsorship         lib/ops/grants.ts loadGrantsSummary(): won grants and sponsorships on the
//                                pipeline at /admin/grants (LIVE-3745), wired in at GRANTS_SOURCE below. The
//                                fiscal sponsor half of that goal is still set by hand, in `ops_goals`.
//   Council, operating rhythm    Set by hand, in the same settings row.
//   Year one start, targets      The same settings row. No row means the defaults in goals-core.ts.
//
// Read-only here (the write is saveGoalsSettings, called only by the gated server action), server-only,
// service-role because platform_settings has no client policies. FAIL-SOFT per source: a source that does
// not answer leaves its goals with a null value, which the page prints as "not available", never as zero.

import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { loadMoney } from './money'
import { loadHostHealthSummary } from './host-health'
import { loadGrantsSummary } from './grants'
import { perRequest, requestNow } from './request-now'
import {
  GOALS_HREF,
  GOALS_SETTINGS_KEY,
  applyGoalsPatch,
  buildGoals,
  parseGoalsSettings,
  type Goal,
  type GoalDetail,
  type GoalsPatch,
  type GoalsSettings,
  type YearOneClock,
} from './goals-core'

/** A grants pipeline the grant goal can read instead of the hand-entered amount. `wonCents` is null when
 *  the pipeline did not answer. */
export type GrantsSource = () => Promise<{ wonCents: number | null }>

/** THE SWAP POINT, now plugged in (LIVE-3745): the grant goal reads the grants pipeline, not the amount
 *  entered by hand. An unreadable pipeline is null, which the page prints as "not available". Set this back
 *  to null and the goal reads the hand-entered amount again. (lib/ops/grants.ts imports this file for the
 *  settings reader; the two only call each other inside functions, so the cycle is safe.) */
const GRANTS_SOURCE: GrantsSource | null = async () => {
  const g = await loadGrantsSummary()
  return { wonCents: g.available ? g.wonCents : null }
}

interface GoalsSummary {
  goals: Goal[]
  doneCount: number
  total: 6
  /** False when not one goal has a value: show "not available", never the empty numbers. */
  available: boolean
  href: typeof GOALS_HREF
}

interface GoalsView {
  generatedAt: string
  goals: GoalDetail[]
  clock: YearOneClock
  doneCount: number
  total: 6
  available: boolean
  /** What is stored, or null when it could not be read (the edit form is then hidden). */
  settings: GoalsSettings | null
  /** Plain words for each source that did not answer. */
  missing: string[]
  href: typeof GOALS_HREF
}

/** What is stored under `ops_goals`. A missing row is the defaults; a failed read THROWS, so a caller
 *  can tell "nothing entered yet" from "could not read". */
export async function readGoalsSettings(): Promise<GoalsSettings> {
  const { data, error } = await createAdminClient().from('platform_settings').select('value').eq('key', GOALS_SETTINGS_KEY).maybeSingle()
  if (error) throw new Error('The goals settings could not be read')
  return parseGoalsSettings((data?.value as string | undefined) ?? null)
}

/** Lay a validated patch over what is stored and save it. Returns before and after, for the audit log.
 *  The caller has gated on Site Admin and parsed the patch with goalsPatchSchema. Throws on a failed
 *  read or write, so a save never overwrites settings it could not read. */
export async function saveGoalsSettings(patch: GoalsPatch, changedBy: string | null): Promise<{ before: GoalsSettings; after: GoalsSettings }> {
  const before = await readGoalsSettings()
  const after = applyGoalsPatch(before, patch)
  const { error } = await createAdminClient()
    .from('platform_settings')
    .upsert({ key: GOALS_SETTINGS_KEY, value: JSON.stringify(after), updated_at: new Date().toISOString(), updated_by: changedBy })
  if (error) throw new Error('The goals could not be saved')
  return { before, after }
}

async function soft<T>(what: string, missing: string[], run: () => Promise<T>): Promise<T | null> {
  try {
    return await run()
  } catch (err) {
    console.error(`[goals] ${what} unreadable:`, err instanceof Error ? err.message : err)
    missing.push(what)
    return null
  }
}

async function readGoals(now: Date, grantsSource: GrantsSource | null): Promise<GoalsView> {
  const missing: string[] = []

  const [settings, money, hosts, grants] = await Promise.all([
    soft('What was entered by hand', missing, readGoalsSettings),
    soft('Money', missing, () => loadMoney(now)),
    soft('Host health', missing, loadHostHealthSummary),
    grantsSource ? soft('The grants pipeline', missing, grantsSource) : Promise.resolve(undefined),
  ])

  const moneyOk = money?.summary.available === true
  if (money && !moneyOk) missing.push('Money')
  const weeklyHosts = hosts?.available ? hosts.outsideHostsWeekly : null
  if (hosts && weeklyHosts === null) missing.push('Host health')

  const { goals, clock, doneCount } = buildGoals({
    settings,
    foundingMembers: moneyOk ? money.mrr.prepaidCount : null,
    weeklyHosts,
    mrrCents: moneyOk ? money.summary.mrrCents : null,
    moneyPartial: moneyOk && money.summary.partial,
    grantPipeline: grantsSource ? { wonCents: grants?.wonCents ?? null } : undefined,
    now,
  })

  return {
    generatedAt: now.toISOString(),
    goals,
    clock,
    doneCount,
    total: 6,
    available: goals.some((g) => g.current !== null),
    settings,
    missing,
    href: GOALS_HREF,
  }
}

/** One goals read per request (LIVE-3747): the scoreboard and the weekly check-in ask in the same page load. */
const goalsAt = perRequest((now) => readGoals(now, GRANTS_SOURCE))

/** Everything /admin/goals shows. Server-only; the caller has gated on staff. Never throws. A caller that
 *  hands in its own grants source gets its own read. */
export async function loadGoals(opts: { now?: Date; grants?: GrantsSource | null } = {}): Promise<GoalsView> {
  const now = opts.now ?? requestNow()
  return opts.grants === undefined ? goalsAt(now) : readGoals(now, opts.grants)
}

/** The numbers a dashboard card needs, and where the full page is. Never throws. */
export async function loadGoalsSummary(opts: { now?: Date; grants?: GrantsSource | null } = {}): Promise<GoalsSummary> {
  const view = await loadGoals(opts)
  return {
    goals: view.goals.map(({ key, label, current, target, unit, percent, status, href }) => ({ key, label, current, target, unit, percent, status, href })),
    doneCount: view.doneCount,
    total: 6,
    available: view.available,
    href: GOALS_HREF,
  }
}
