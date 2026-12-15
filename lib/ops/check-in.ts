// THE WEEKLY CHECK-IN, THE READS AND THE ONE WRITE (LIVE-3743).
//
// The COO and the Janitor meet every week on priorities, blockers and what gets built next. /admin/check-in
// is the page they open together: an agenda that writes itself from the numbers, the record of the meeting,
// and the list of past check-ins. All the rules (what a week is, when an agenda item fires, how the form is
// cleaned, the snapshot) live in check-in-core.ts, which is pure and tested. This file only reads and saves.
//
// WHERE EACH AGENDA AREA COMES FROM. Every one is read through the loader its own page uses, so the agenda
// and the page behind a number cannot disagree:
//   Money      loadMoney() (lib/ops/money.ts), and Site Watch's 7 day failed-payment and dispute count.
//   Hosts      loadHostHealth() (lib/ops/host-health.ts).
//   Growth     new accounts, RSVPs and new Spaces, counted the way /admin/activity lists them (system
//              accounts left out; an RSVP is a going row not waiting on approval, as on /admin/hosts).
//   Pipeline   open follow-ups on Frequency's own pipeline due through today (the same day cut as
//              countOpenTasks in lib/crm/pipeline.ts), and walkthrough bookings that start this week.
//   Support    open tickets (lib/support OPEN_STATUSES) and the oldest of them.
//   Site       readSiteWatch(): open findings marked "Fix today".
//   Team       loadTeamBoard(): overdue to-dos across the Team, Deals left out.
//   Carried    action items from earlier check-ins that are not done (ops_checkin_items).
//   Goals      loadGoalsSummary() (lib/ops/goals.ts): the year-one goals that are behind their pace (LIVE-3747).
//
// FAIL-SOFT, per area: a read that breaks makes that one area "not available" and the rest still renders.
// Nothing here shows a made-up zero. STORAGE MAY NOT EXIST YET: the page ships before its migration is
// applied, so a missing ops_checkins table is `storage: 'off'` (the agenda shows, saving does not), never
// a crash.
//
// Staff-only (the page and the action gate before calling), server-only, service-role because the tables
// are service-role only and the agenda reads across every Space. events.location is never selected.

import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { logAdminAction } from '@/lib/admin/audit'
import { WALKTHROUGH_OPTIONS } from '@/lib/events/creator-call'
import { readPayments } from '@/lib/site-watch/collect'
import { readSiteWatch } from '@/lib/site-watch/run'
import { loadRootSpaceId } from '@/lib/spaces/store'
import { OPEN_STATUSES } from '@/lib/support/types'
import { loadTeamBoard } from '@/lib/team/team'
import { HOME_TZ } from '@/lib/time/home-zone'
import { zonedWallClockToInstant } from '@/lib/time/zone'
import { loadGoalsSummary } from './goals'
import { loadHostHealth } from './host-health'
import { atZero } from './host-health-core'
import { loadMoney } from './money'
import { requestNow } from './request-now'
import {
  CHECK_IN_HREF,
  addDays,
  buildAgenda,
  carriedOver,
  dayKey,
  goalsAgendaIn,
  isOverdue,
  mergeSnapshot,
  parseSnapshot,
  parseWeek,
  planItemChanges,
  summarizePast,
  weekStartOf,
  type ActionItem,
  type Agenda,
  type AgendaInput,
  type CheckInSnapshot,
  type CheckInSummary,
  type GoalsAgendaIn,
  type GrowthAgendaIn,
  type HostsAgendaIn,
  type ItemDraft,
  type ItemEdit,
  type MoneyAgendaIn,
  type PastCheckIn,
  type PipelineAgendaIn,
  type SiteAgendaIn,
  type SupportAgendaIn,
  type TeamAgendaIn,
  type Trend,
} from './check-in-core'
import { OPEN_TASK_STATUSES } from '@/lib/crm/tasks-core'

type Row = Record<string, unknown>
type Res = { data: Row[] | null; error: { message?: string; code?: string } | null; count?: number | null }
interface Query extends PromiseLike<Res> {
  select: (cols: string, opts?: { count: 'exact'; head: boolean }) => Query
  insert: (rows: Row[]) => Query
  update: (row: Row) => Query
  upsert: (row: Row, opts: { onConflict: string }) => Query
  delete: () => Query
  eq: (k: string, v: unknown) => Query
  neq: (k: string, v: unknown) => Query
  in: (k: string, v: readonly string[]) => Query
  is: (k: string, v: null) => Query
  not: (k: string, op: string, v: null) => Query
  gte: (k: string, v: string) => Query
  lt: (k: string, v: string) => Query
  order: (k: string, o: { ascending: boolean }) => Query
  limit: (n: number) => Query
}
type Db = { from: (table: string) => Query }

const DAY_MS = 86_400_000
const CHURN_SOURCES: ReadonlySet<string> = new Set(['Founder records', 'Hand-recorded agreements', 'Space subscriptions', 'Crew memberships'])
const PAST_LIMIT = 26
const ITEM_LIMIT = 500

const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null)
const list = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.length > 0) : [])
const iso = (ms: number) => new Date(ms).toISOString()

/** Rows of a read, or a throw: Supabase answers a failed read with `error`, not an exception. */
async function rows(q: Query): Promise<Row[]> {
  const { data, error } = await q
  if (error) throw Object.assign(new Error(error.message ?? 'read failed'), { code: error.code })
  return data ?? []
}

/** A head count, or a throw. Never a zero for a read that failed. */
async function count(q: Query): Promise<number> {
  const { count: n, error } = await q
  if (error || typeof n !== 'number') throw new Error(error?.message ?? 'count failed')
  return n
}

/** One area's numbers, or null when its read broke. The page says "not available" for a null. */
async function soft<T>(label: string, fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn()
  } catch (err) {
    console.error(`[check-in] ${label} could not be read:`, err instanceof Error ? err.message : err)
    return null
  }
}

/** The instant a calendar day starts in the home time zone. */
function dayStart(day: string): Date {
  const [y, m, d] = day.split('-').map(Number)
  return zonedWallClockToInstant(y, m, d, 0, 0, 0, HOME_TZ)
}

/** The Team board. loadTeamBoard() hands back the board together with the charts (LIVE-3723); the agenda
 *  and the people list read the board only. */
const readBoard = async (now: Date) => (await loadTeamBoard(now)).board
type Board = Awaited<ReturnType<typeof readBoard>>

// ── The agenda's reads ──────────────────────────────────────────────────────────────────────────

async function readMoney(db: Db, now: Date): Promise<MoneyAgendaIn> {
  const view = await loadMoney(now)
  if (!view.summary.available) throw new Error('the money view is not available')
  const s = view.summary
  const pay = await soft('failed payments', () => readPayments(db as unknown as ReturnType<typeof createAdminClient>, now.getTime()))
  const today = dayKey(now)
  const [year, month, day] = today.split('-').map(Number)
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const monthName = (m: number) => new Date(Date.UTC(year, m - 1, 1)).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long' })
  // "Who stopped" is built from these four reads (lib/ops/money.ts); with one missing, the list may be short.
  const churnReadable = !view.unreadable.some((u) => CHURN_SOURCES.has(u))
  return {
    mrrCents: s.mrrCents,
    mrrTargetCents: s.mrrTargetCents,
    payingCount: s.payingCount,
    netThisMonthCents: s.netThisMonthCents,
    netLastMonthCents: s.netLastMonthCents,
    monthName: monthName(month),
    lastMonthName: monthName(month === 1 ? 12 : month - 1),
    monthProgress: day / daysInMonth,
    stopped7d: churnReadable ? view.churn.last30.filter((e) => now.getTime() - Date.parse(e.at) <= 7 * DAY_MS).map((e) => ({ name: e.name })) : null,
    failed7d: pay?.failed ?? null,
    disputes7d: pay?.disputes ?? null,
    partial: s.partial,
  }
}

async function readHosts(now: Date): Promise<{ agenda: HostsAgendaIn; weekly: number }> {
  const health = await loadHostHealth()
  if (!health.available || !health.numbers) throw new Error('host health is not available')
  const n = health.numbers
  // Event times are kept as wall-clock digits, so "the next 7 days" is cut on home days, not instants.
  const until = `${addDays(dayKey(now), 7)}T00:00:00`
  const atZeroThisWeek = health.rows
    .filter((r) => atZero(r) && !!r.nextEventAt && r.nextEventAt.slice(0, 19) < until)
    .sort((a, b) => b.upcoming - a.upcoming)
    .map((r) => ({ name: r.name, events: r.upcoming }))
  return { agenda: { weekly: n.outsideHostsWeekly, target: n.outsideHostsWeeklyTarget, atZeroThisWeek, newSpacesNoEvent: n.newSpacesNoEvent }, weekly: n.outsideHostsWeekly }
}

async function readGrowth(db: Db, now: Date): Promise<GrowthAgendaIn> {
  const t = now.getTime()
  const [a, b, c] = [iso(t - 14 * DAY_MS), iso(t - 7 * DAY_MS), iso(t)]
  const head = { count: 'exact', head: true } as const
  const trend = (label: string, q: (from: string, to: string) => Query): Promise<Trend | null> =>
    soft(label, async () => {
      const [last7, prior7] = await Promise.all([count(q(b, c)), count(q(a, b))])
      return { last7, prior7 }
    })
  const today = dayKey(now)
  const [accounts, rsvps, spaces, events] = await Promise.all([
    trend('new accounts', (from, to) => db.from('profiles').select('id', head).eq('is_system', false).gte('created_at', from).lt('created_at', to)),
    trend('RSVPs', (from, to) => db.from('event_rsvps').select('id', head).eq('status', 'going').neq('approval_status', 'pending').gte('created_at', from).lt('created_at', to)),
    trend('new Spaces', (from, to) => db.from('spaces').select('id', head).gte('created_at', from).lt('created_at', to)),
    soft('events in the next 7 days', async () => {
      const coming = (
        await rows(db.from('events').select('id, is_cancelled').is('removed_at', null).eq('status', 'published').gte('starts_at', `${today}T00:00:00Z`).lt('starts_at', `${addDays(today, 7)}T00:00:00Z`).limit(1000))
      ).filter((e) => e.is_cancelled !== true)
      const ids = coming.map((e) => String(e.id))
      const withRsvps = new Set<string>()
      for (let i = 0; i < ids.length; i += 200) {
        const going = await rows(db.from('event_rsvps').select('event_id').eq('status', 'going').neq('approval_status', 'pending').in('event_id', ids.slice(i, i + 200)).limit(5000))
        for (const r of going) withRsvps.add(String(r.event_id))
      }
      return { total: ids.length, withRsvps: withRsvps.size }
    }),
  ])
  return { accounts, rsvps, spaces, eventsNext7: events?.total ?? null, eventsNext7WithRsvps: events?.withRsvps ?? null }
}

async function readPipeline(db: Db, now: Date, weekStart: string): Promise<PipelineAgendaIn> {
  const [followUps, walkthroughs] = await Promise.all([
    soft('Deal follow-ups', async () => {
      const rootId = await loadRootSpaceId()
      if (!rootId) throw new Error('no root Space')
      // Due today or overdue, by the home day: the same cut countOpenTasks({ dueThroughToday }) makes.
      const cutoff = `${addDays(dayKey(now), 1)}T00:00:00.000Z`
      const due = await rows(db.from('crm_tasks').select('id, deal_id').eq('space_id', rootId).in('status', OPEN_TASK_STATUSES).is('plan_id', null).lt('due_at', cutoff).limit(1000))
      return { total: due.length, deals: new Set(due.map((d) => str(d.deal_id)).filter(Boolean)).size }
    }),
    soft('walkthroughs', () =>
      count(
        db.from('space_bookings').select('id', { count: 'exact', head: true })
          .in('service_type_id', WALKTHROUGH_OPTIONS.map((o) => o.serviceId))
          .neq('status', 'cancelled')
          .gte('starts_at', dayStart(weekStart).toISOString())
          .lt('starts_at', dayStart(addDays(weekStart, 7)).toISOString()),
      ),
    ),
  ])
  return { followUpsDue: followUps?.total ?? null, dealsWithFollowUpsDue: followUps?.deals ?? null, walkthroughsThisWeek: walkthroughs }
}

async function readSupport(db: Db): Promise<SupportAgendaIn> {
  const open = await rows(db.from('support_tickets').select('id, created_at').in('status', OPEN_STATUSES).order('created_at', { ascending: true }).limit(1000))
  return { open: open.length, oldestAt: str(open[0]?.created_at) }
}

async function readSite(): Promise<SiteAgendaIn> {
  const { findings } = await readSiteWatch()
  return { fixToday: findings.filter((f) => f.severity === 'critical' && f.status === 'open').map((f) => ({ title: f.title })) }
}

/** The year-one goals, read through the loader /admin/goals uses. A goals read with not one value is a
 *  throw, so the area says "not available" rather than "nothing flagged". */
async function readGoals(now: Date): Promise<GoalsAgendaIn> {
  const summary = await loadGoalsSummary({ now })
  if (!summary.available) throw new Error('the goals are not available')
  return goalsAgendaIn(summary.goals, summary.href)
}

// ── Storage ─────────────────────────────────────────────────────────────────────────────────────

/** on: check-ins can be read and saved. off: the tables are not there yet. error: they could not be read. */
type CheckInStorage = 'on' | 'off' | 'error'

/** Postgres and the API's own codes for "this table does not exist". */
const isMissingTable = (err: unknown): boolean => {
  const code = (err as { code?: string } | null)?.code
  const message = err instanceof Error ? err.message : ''
  return code === '42P01' || code === 'PGRST205' || /could not find the table|relation .* does not exist/i.test(message)
}

interface CheckInRecord {
  weekStart: string
  priorities: string[]
  blockers: string[]
  buildNext: string[]
  notes: string
  attendeeIds: string[]
  snapshot: CheckInSnapshot | null
  updatedAt: string | null
}

const toRecord = (r: Row): CheckInRecord => ({
  weekStart: String(r.week_start),
  priorities: list(r.priorities),
  blockers: list(r.blockers),
  buildNext: list(r.build_next),
  notes: str(r.notes) ?? '',
  attendeeIds: list(r.attendee_ids),
  snapshot: parseSnapshot(r.snapshot),
  updatedAt: str(r.updated_at),
})

const toItem = (r: Row): ActionItem => ({
  id: String(r.id),
  weekStart: String(r.week_start),
  body: String(r.body ?? ''),
  ownerId: str(r.owner_profile_id),
  dueOn: str(r.due_on),
  doneAt: str(r.done_at),
})

interface Stored {
  storage: CheckInStorage
  records: CheckInRecord[]
  items: ActionItem[]
}

/** Every saved check-in (newest first, the last half year) and every action item on them. */
async function readStored(db: Db): Promise<Stored> {
  try {
    const [records, items] = await Promise.all([
      rows(db.from('ops_checkins').select('week_start, priorities, blockers, build_next, notes, attendee_ids, snapshot, updated_at').order('week_start', { ascending: false }).limit(PAST_LIMIT)),
      rows(db.from('ops_checkin_items').select('id, week_start, body, owner_profile_id, due_on, done_at, sort, created_at').order('sort', { ascending: true }).order('created_at', { ascending: true }).limit(ITEM_LIMIT)),
    ])
    return { storage: 'on', records: records.map(toRecord), items: items.map(toItem) }
  } catch (err) {
    if (isMissingTable(err)) return { storage: 'off', records: [], items: [] }
    console.error('[check-in] saved check-ins could not be read:', err instanceof Error ? err.message : err)
    return { storage: 'error', records: [], items: [] }
  }
}

export interface CheckInPerson {
  id: string
  name: string
}

/** Who can own an action item or be marked as there: the Team, and the Site Admins and Janitors. */
async function readPeople(db: Db, board: Board | null): Promise<CheckInPerson[]> {
  const people = new Map<string, string>()
  for (const c of board?.cards ?? []) if (!c.pending) people.set(c.id, c.name)
  const staff = await soft('staff', async () => {
    const [byRole, team] = await Promise.all([
      rows(db.from('profiles').select('id, display_name, handle').in('web_role', ['admin', 'janitor']).limit(200)),
      rows(db.from('team_members').select('profile_id').limit(200)),
    ])
    const extra = team.map((t) => str(t.profile_id)).filter((id): id is string => !!id && !byRole.some((p) => p.id === id))
    const more = extra.length ? await rows(db.from('profiles').select('id, display_name, handle').in('id', extra)) : []
    return [...byRole, ...more]
  })
  for (const p of staff ?? []) {
    const id = str(p.id)
    if (id && !people.has(id)) people.set(id, str(p.display_name) ?? (str(p.handle) ? `@${p.handle}` : 'A teammate'))
  }
  return [...people].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name))
}

// ── The page ────────────────────────────────────────────────────────────────────────────────────

export interface CheckInPage {
  generatedAt: string
  /** The Monday of the week shown, and of the week it is now. */
  weekStart: string
  currentWeek: string
  isCurrent: boolean
  /** The agenda from today's numbers. Null on a past week: yesterday's numbers cannot be rebuilt. */
  agenda: Agenda | null
  /** Today's headline numbers (this week), or the ones frozen when that week was saved (a past week). */
  headline: CheckInSnapshot | null
  /** The numbers saved with the newest check-in before the week shown, for the week-over-week change. */
  previous: CheckInSnapshot | null
  previousWeek: string | null
  record: CheckInRecord | null
  /** This week's action items, then the ones carried over from earlier weeks (current week only). */
  items: ActionItem[]
  carriedIds: string[]
  past: PastCheckIn[]
  people: CheckInPerson[]
  storage: CheckInStorage
}

interface Live {
  agenda: Agenda
  headline: CheckInSnapshot
}

/** The agenda and the headline numbers, from today. Each area fails on its own. */
async function loadLive(db: Db, now: Date, weekStart: string, stored: Stored, board: Board | null): Promise<Live> {
  const [money, hosts, growth, pipeline, support, site, goals] = await Promise.all([
    soft('money', () => readMoney(db, now)),
    soft('hosts', () => readHosts(now)),
    soft('growth', () => readGrowth(db, now)),
    soft('pipeline', () => readPipeline(db, now, weekStart)),
    soft('support', () => readSupport(db)),
    soft('Site Watch', () => readSite()),
    soft('goals', () => readGoals(now)),
  ])
  const team: TeamAgendaIn | null = board ? { overdueTodos: board.totals.overdueTodos } : null
  const today = dayKey(now)
  const carried = carriedOver(stored.items, weekStart)
  const previous = stored.records.find((r) => r.weekStart < weekStart && r.snapshot)?.snapshot ?? null
  const input: AgendaInput = {
    now: now.getTime(),
    money,
    hosts: hosts?.agenda ?? null,
    growth,
    pipeline,
    support,
    site,
    team,
    carried: stored.storage === 'off' ? undefined : stored.storage === 'error' ? null : { open: carried.length, overdue: carried.filter((i) => isOverdue(i, today)).length },
    goals,
    previous,
  }
  return {
    agenda: buildAgenda(input),
    headline: {
      mrrCents: money?.mrrCents ?? null,
      payingCount: money?.payingCount ?? null,
      weeklyHosts: hosts?.weekly ?? null,
      newAccounts: growth?.accounts?.last7 ?? null,
      rsvps: growth?.rsvps?.last7 ?? null,
      takenAt: now.toISOString(),
    },
  }
}

/** Everything /admin/check-in shows for one week. Server-only; the caller has gated on staff. Never throws. */
export async function loadCheckIn(weekRaw?: string | null, now: Date = requestNow()): Promise<CheckInPage> {
  const currentWeek = weekStartOf(now)
  const weekStart = parseWeek(weekRaw, currentWeek)
  const isCurrent = weekStart === currentWeek
  const page: CheckInPage = {
    generatedAt: now.toISOString(), weekStart, currentWeek, isCurrent, agenda: null, headline: null, previous: null, previousWeek: null,
    record: null, items: [], carriedIds: [], past: [], people: [], storage: 'error',
  }
  let db: Db
  try {
    db = createAdminClient() as unknown as Db
  } catch {
    if (isCurrent) page.agenda = buildAgenda({ now: now.getTime(), money: null, hosts: null, growth: null, pipeline: null, support: null, site: null, team: null, carried: null, previous: null })
    return page
  }

  const [stored, board] = await Promise.all([readStored(db), soft('the team', () => readBoard(now))])
  const people = await readPeople(db, board)
  const nameOf = (id: string) => people.find((p) => p.id === id)?.name ?? null
  const record = stored.records.find((r) => r.weekStart === weekStart) ?? null
  const before = stored.records.find((r) => r.weekStart < weekStart && r.snapshot) ?? null
  const mine = stored.items.filter((i) => i.weekStart === weekStart)
  const carried = isCurrent ? carriedOver(stored.items, weekStart) : []
  const live = isCurrent ? await loadLive(db, now, weekStart, stored, board) : null

  return {
    ...page,
    agenda: live?.agenda ?? null,
    headline: live ? live.headline : (record?.snapshot ?? null),
    previous: before?.snapshot ?? null,
    previousWeek: before?.weekStart ?? null,
    record,
    items: [...mine, ...carried],
    carriedIds: carried.map((i) => i.id),
    past: summarizePast(stored.records.map((r) => ({ weekStart: r.weekStart, attendeeIds: r.attendeeIds })), stored.items, nameOf),
    people,
    storage: stored.storage,
  }
}

/** The few numbers a dashboard card needs, and where the full page lives. Never a made-up zero. */
export async function loadCheckInSummary(now: Date = requestNow()): Promise<CheckInSummary> {
  const weekStart = weekStartOf(now)
  const off: CheckInSummary = { weekStart, agendaCount: null, flaggedCount: null, openActionItems: null, lastCheckInWeek: null, available: false, href: CHECK_IN_HREF }
  try {
    const db = createAdminClient() as unknown as Db
    const [stored, board] = await Promise.all([readStored(db), soft('the team', () => readBoard(now))])
    const { agenda } = await loadLive(db, now, weekStart, stored, board)
    const available = agenda.sections.some((s) => s.state !== 'unavailable')
    return {
      weekStart,
      agendaCount: available ? agenda.agendaCount : null,
      flaggedCount: available ? agenda.flaggedCount : null,
      openActionItems: stored.storage === 'on' ? stored.items.filter((i) => !i.doneAt).length : null,
      lastCheckInWeek: stored.records[0]?.weekStart ?? null,
      available,
      href: CHECK_IN_HREF,
    }
  } catch (err) {
    console.error('[check-in] summary failed:', err instanceof Error ? err.message : err)
    return off
  }
}

// ── The one write ───────────────────────────────────────────────────────────────────────────────

interface CheckInSave {
  week: string
  priorities: string[]
  blockers: string[]
  buildNext: string[]
  notes: string
  attendeeIds: string[]
  edits: ItemEdit[]
  drafts: ItemDraft[]
}

export type SaveResult = { ok: true; weekStart: string } | { ok: false; reason: 'off' | 'failed'; weekStart: string }

/**
 * Save one week's check-in: the three lists, the notes, who was there and the action items. Saving the
 * current week also freezes today's headline numbers into the record; a past week keeps the numbers it
 * was saved with. The caller has gated on staff and cleaned the lists; this checks everything that names
 * a row (which items may change, who may own one) against what is stored. Audited. Never throws.
 */
export async function saveCheckIn(input: CheckInSave, actorId: string, now: Date = new Date()): Promise<SaveResult> {
  const currentWeek = weekStartOf(now)
  const weekStart = parseWeek(input.week, currentWeek)
  const isCurrent = weekStart === currentWeek
  try {
    const db = createAdminClient() as unknown as Db
    const stored = await readStored(db)
    if (stored.storage !== 'on') return { ok: false, reason: stored.storage === 'off' ? 'off' : 'failed', weekStart }

    const board = await soft('the team', () => readBoard(now))
    const people = new Set((await readPeople(db, board)).map((p) => p.id))
    const was = stored.records.find((r) => r.weekStart === weekStart) ?? null
    const row: Row = {
      week_start: weekStart,
      priorities: input.priorities,
      blockers: input.blockers,
      build_next: input.buildNext,
      notes: input.notes || null,
      attendee_ids: [...new Set(input.attendeeIds.filter((id) => people.has(id)))],
      updated_by: actorId,
      updated_at: now.toISOString(),
    }
    if (!was) row.created_by = actorId
    if (isCurrent) row.snapshot = mergeSnapshot((await loadLive(db, now, weekStart, stored, board)).headline, was?.snapshot ?? null)
    await rows(db.from('ops_checkins').upsert(row, { onConflict: 'week_start' }).select('week_start'))

    // The items this page was allowed to show: this week's, and (on the current week) the ones carried over.
    const editable = [...stored.items.filter((i) => i.weekStart === weekStart), ...(isCurrent ? carriedOver(stored.items, weekStart) : [])]
    const changes = planItemChanges({ saved: editable, edits: input.edits, drafts: input.drafts, ownerIds: people, nowIso: now.toISOString() })
    for (const u of changes.update) {
      const patch: Row = { body: u.body, owner_profile_id: u.ownerId, due_on: u.dueOn, done_at: u.doneAt }
      if (u.doneChanged) patch.done_by = u.doneAt ? actorId : null
      await rows(db.from('ops_checkin_items').update(patch).eq('id', u.id).select('id'))
    }
    if (changes.remove.length) await rows(db.from('ops_checkin_items').delete().in('id', changes.remove).select('id'))
    if (changes.insert.length) {
      const base = stored.items.filter((i) => i.weekStart === weekStart).length
      await rows(
        db.from('ops_checkin_items')
          .insert(changes.insert.map((d, i) => ({ week_start: weekStart, body: d.body, owner_profile_id: d.ownerId, due_on: d.dueOn, sort: base + i, created_by: actorId })))
          .select('id'),
      )
    }

    await logAdminAction({
      actorId,
      action: 'ops.checkin.save',
      targetType: 'ops_checkin',
      targetId: weekStart,
      detail: {
        priorities: input.priorities.length, blockers: input.blockers.length, build_next: input.buildNext.length,
        items_added: changes.insert.length, items_changed: changes.update.length, items_removed: changes.remove.length,
        items_done: changes.update.filter((u) => u.doneChanged && u.doneAt).length, snapshot: isCurrent,
      },
    })
    return { ok: true, weekStart }
  } catch (err) {
    console.error('[check-in] save failed:', err instanceof Error ? err.message : err)
    return { ok: false, reason: isMissingTable(err) ? 'off' : 'failed', weekStart }
  }
}
