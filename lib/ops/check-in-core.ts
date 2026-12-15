// THE WEEKLY CHECK-IN, THE RULES (LIVE-3743). Pure: no database, no clock of its own, no server imports.
//
// The COO role says: "Weekly: COO and Janitor check-in on priorities, blockers and what gets built next."
// /admin/check-in is the page the two of them open together. This file holds everything that can be tested
// without a database:
//
//   1. THE WEEK. Monday to Sunday in the home time zone. A week is named by its Monday, as YYYY-MM-DD.
//   2. THE AGENDA. buildAgenda() turns this week's numbers into plain sentences. An item appears only when
//      its rule fires, so a quiet area says "Nothing flagged" instead of padding. Every item carries the
//      number, a link to the page behind it, and a weight (0 to 100) that says how much it needs talking
//      about. An area whose numbers could not be read says "not available"; the others still show.
//   3. THE RECORD. What the form sends, cleaned: three short lists, action items, notes.
//   4. THE SNAPSHOT. The headline numbers frozen when a week is saved, and the change since the week before.
//
// "The last 7 days" and "the 7 days before" are rolling windows counted back from now, the same windows
// /admin/hosts uses, so a Monday meeting has a full week of numbers to look at instead of a few hours.

import { HOME_TZ } from '@/lib/time/home-zone'
import { dollars, tileDollars } from './money-core'

export const CHECK_IN_HREF = '/admin/check-in'

const DAY_MS = 86_400_000
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/

// ── 1. The week ─────────────────────────────────────────────────────────────────────────────────

/** A calendar day moved by `n` days. Days are plain dates, so no time zone is involved. */
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** The calendar day it is at `at` in `timeZone`, as YYYY-MM-DD. */
export function dayKey(at: Date | number, timeZone: string = HOME_TZ): string {
  const d = typeof at === 'number' ? new Date(at) : at
  try {
    return d.toLocaleDateString('en-CA', { timeZone })
  } catch {
    return d.toISOString().slice(0, 10)
  }
}

/** The Monday of the week a calendar day falls in. */
export function mondayOf(day: string): string {
  const dow = (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7
  return addDays(day, -dow)
}

/** The Monday of the week `now` falls in, in the home time zone. */
export function weekStartOf(now: Date | number, timeZone: string = HOME_TZ): string {
  return mondayOf(dayKey(now, timeZone))
}

/** Which week the page shows: `?week=` snapped to its Monday. Anything unreadable, or a week that has not
 *  started yet, is the current week. */
export function parseWeek(raw: string | null | undefined, currentWeek: string): string {
  if (!raw || !DAY_RE.test(raw) || Number.isNaN(Date.parse(`${raw}T00:00:00Z`))) return currentWeek
  const monday = mondayOf(raw)
  return monday > currentWeek ? currentWeek : monday
}

/** "Dec 14 to Dec 20, 2026". */
export function weekLabel(weekStart: string): string {
  const fmt = (day: string, year: boolean) =>
    new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', ...(year ? { year: 'numeric' } : {}) })
  return `${fmt(weekStart, false)} to ${fmt(addDays(weekStart, 6), true)}`
}

// ── 2. The agenda ───────────────────────────────────────────────────────────────────────────────

type AgendaArea = 'money' | 'hosts' | 'growth' | 'pipeline' | 'support' | 'site' | 'team' | 'carried' | 'goals'

interface AgendaItem {
  area: AgendaArea
  /** One plain sentence. It holds the number too, so it reads on its own. */
  sentence: string
  /** The number behind the sentence, short enough for a badge. */
  value: string
  /** The page behind the number. */
  href: string
  /** 0 to 100: how much this needs talking about. */
  weight: number
  /** flag = needs talking about. note = worth knowing, nothing to fix. */
  tone: 'flag' | 'note'
}

type AgendaState = 'flagged' | 'noted' | 'quiet' | 'unavailable'

export interface AgendaSection {
  area: AgendaArea
  title: string
  href: string
  state: AgendaState
  /** Heaviest first. */
  items: AgendaItem[]
  /** Numbers in this area that could not be read, in plain words. */
  missing: string[]
}

export interface Agenda {
  /** Flagged areas first (heaviest first), then noted, then quiet, then the ones not available. */
  sections: AgendaSection[]
  agendaCount: number
  flaggedCount: number
}

/** A count over the last 7 days and over the 7 days before. */
export interface Trend {
  last7: number
  prior7: number
}

export interface MoneyAgendaIn {
  mrrCents: number
  mrrTargetCents: number
  payingCount: number
  netThisMonthCents: number
  netLastMonthCents: number
  /** "December", "November". */
  monthName: string
  lastMonthName: string
  /** How far through this month we are, 0 to 1. */
  monthProgress: number
  /** Who stopped paying in the last 7 days. Null when that could not be read. */
  stopped7d: { name: string }[] | null
  failed7d: number | null
  disputes7d: number | null
  /** Some source did not answer, so a number may be short. */
  partial: boolean
}

export interface HostsAgendaIn {
  weekly: number
  target: number
  /** Outside hosts with an event in the next 7 days and no RSVP on anything coming up, most events first. */
  atZeroThisWeek: { name: string; events: number }[]
  newSpacesNoEvent: number
}

export interface GrowthAgendaIn {
  accounts: Trend | null
  rsvps: Trend | null
  spaces: Trend | null
  /** Published events in the next 7 days, and how many of them have an RSVP. */
  eventsNext7: number | null
  eventsNext7WithRsvps: number | null
}

export interface PipelineAgendaIn {
  /** Open follow-ups on Frequency's own pipeline that are due today or overdue, and the Deals they sit on. */
  followUpsDue: number | null
  dealsWithFollowUpsDue: number | null
  walkthroughsThisWeek: number | null
}

export interface SupportAgendaIn {
  open: number
  /** When the oldest open ticket was opened. */
  oldestAt: string | null
}

export interface SiteAgendaIn {
  /** Open Site Watch findings marked "Fix today". */
  fixToday: { title: string }[]
}

export interface TeamAgendaIn {
  overdueTodos: number
}

interface CarriedAgendaIn {
  /** Action items from earlier check-ins that are not done, and how many of those are past their due date. */
  open: number
  overdue: number
}

/** THE GOALS SLOT (optional). The goals page (/admin/goals, lib/ops/goals.ts) is built apart from this one.
 *  The loader fills this from loadGoalsSummary() through goalsAgendaIn() below (LIVE-3747). Left
 *  undefined, the agenda has no Goals area at all. Null means the goals could not be read. */
export interface GoalsAgendaIn {
  offTrack: number
  total: number
  href: string
  /** The goals that are off track, to name the first few. */
  names?: string[]
}

/** The Goals area from the goals a dashboard card reads (loadGoalsSummary). Off track is a goal behind the
 *  pace its year needs. Before year one has a start date no goal has a pace, so none is off track. PURE. */
export function goalsAgendaIn(goals: readonly { label: string; status: string | null }[], href: string): GoalsAgendaIn {
  const behind = goals.filter((g) => g.status === 'behind')
  return { offTrack: behind.length, total: goals.length, href, names: behind.map((g) => g.label) }
}

export interface AgendaInput {
  now: number
  /** Each area: its numbers, or null when they could not be read. */
  money: MoneyAgendaIn | null
  hosts: HostsAgendaIn | null
  growth: GrowthAgendaIn | null
  pipeline: PipelineAgendaIn | null
  support: SupportAgendaIn | null
  site: SiteAgendaIn | null
  team: TeamAgendaIn | null
  /** Undefined when check-ins are not saved yet (the table is not there), so there is nothing to carry. */
  carried?: CarriedAgendaIn | null
  goals?: GoalsAgendaIn | null
  /** The headline numbers saved with the last check-in before this week, to say what changed. */
  previous: CheckInSnapshot | null
}

const AREA: Record<AgendaArea, { title: string; href: string }> = {
  money: { title: 'Money', href: '/admin/money' },
  hosts: { title: 'Hosts', href: '/admin/hosts' },
  growth: { title: 'Growth', href: '/admin/activity' },
  pipeline: { title: 'Pipeline', href: '/admin/crm/pipeline' },
  support: { title: 'Support', href: '/admin/support' },
  site: { title: 'Site', href: '/admin/site-watch' },
  team: { title: 'Team', href: '/admin/team' },
  carried: { title: 'Carried over', href: `${CHECK_IN_HREF}#action-items` },
  goals: { title: 'Goals', href: '/admin/goals' },
}

/** The order areas with nothing to say are listed in. */
const AREA_ORDER: readonly AgendaArea[] = ['money', 'hosts', 'growth', 'pipeline', 'support', 'site', 'team', 'carried', 'goals']

const plural = (n: number, one: string, many: string = `${one}s`) => `${n} ${n === 1 ? one : many}`
const isAre = (n: number) => (n === 1 ? 'is' : 'are')
const hasHave = (n: number) => (n === 1 ? 'has' : 'have')

/** "Ana", "Ana and Bo", "Ana, Bo and Cy", "Ana, Bo, Cy and 2 more". */
export function nameList(names: readonly string[], show = 3): string {
  const clean = names.map((n) => n.trim()).filter(Boolean)
  const head = clean.slice(0, show)
  const rest = clean.length - head.length
  if (head.length === 0) return ''
  if (rest > 0) return `${head.join(', ')} and ${rest} more`
  if (head.length === 1) return head[0]
  return `${head.slice(0, -1).join(', ')} and ${head[head.length - 1]}`
}

/** Whole days between two instants, never below zero. */
export function daysBetween(fromIso: string | null, now: number): number | null {
  if (!fromIso) return null
  const t = Date.parse(fromIso)
  if (!Number.isFinite(t)) return null
  return Math.max(0, Math.floor((now - t) / DAY_MS))
}

type Push = (item: Omit<AgendaItem, 'area'>) => void

/** The shared rule for a weekly count: down is flagged, up is noted, none two weeks running is flagged,
 *  and level says nothing. */
function trendItem(push: Push, t: Trend, o: { one: string; many: string; href: string; weight: number }): void {
  const what = (n: number) => (n === 1 ? o.one : o.many)
  if (t.last7 === 0 && t.prior7 === 0) {
    push({ sentence: `No ${o.many} in the last two weeks.`, value: '0', href: o.href, weight: o.weight, tone: 'flag' })
  } else if (t.last7 < t.prior7) {
    const lead = t.last7 === 0 ? `No ${o.many}` : `${t.last7} ${what(t.last7)}`
    push({ sentence: `${lead} in the last 7 days, down from ${t.prior7} the week before.`, value: `${t.last7}`, href: o.href, weight: o.weight, tone: 'flag' })
  } else if (t.last7 > t.prior7) {
    push({ sentence: `${t.last7} ${what(t.last7)} in the last 7 days, up from ${t.prior7} the week before.`, value: `${t.last7}`, href: o.href, weight: Math.round(o.weight / 3), tone: 'note' })
  }
}

function moneyItems(m: MoneyAgendaIn, previous: CheckInSnapshot | null, push: Push, missing: string[]): void {
  const href = AREA.money.href
  if (m.partial) missing.push('some payment records (a number here may be short)')

  const before = previous?.mrrCents ?? null
  const goal = `against the ${dollars(m.mrrTargetCents)} goal`
  if (before === null) {
    push({ sentence: `Monthly recurring revenue is ${dollars(m.mrrCents)} from ${plural(m.payingCount, 'paying account')}, ${goal}.`, value: dollars(m.mrrCents), href, weight: 20, tone: 'note' })
  } else if (m.mrrCents < before) {
    push({ sentence: `Monthly recurring revenue is ${dollars(m.mrrCents)}, down ${dollars(before - m.mrrCents)} since the last check-in.`, value: dollars(m.mrrCents), href, weight: 82, tone: 'flag' })
  } else if (m.mrrCents > before) {
    push({ sentence: `Monthly recurring revenue is ${dollars(m.mrrCents)}, up ${dollars(m.mrrCents - before)} since the last check-in, ${goal}.`, value: dollars(m.mrrCents), href, weight: 30, tone: 'note' })
  }

  // Net this month against last: only said when it is behind last month's pace, or already past it.
  const pace = Math.round(m.netLastMonthCents * Math.min(1, Math.max(0, m.monthProgress)))
  if (m.netLastMonthCents > 0 && m.netThisMonthCents < pace) {
    push({
      sentence: `${m.monthName} net is ${dollars(m.netThisMonthCents)} so far, behind ${m.lastMonthName}, which was at about ${dollars(pace)} by this point and ended at ${dollars(m.netLastMonthCents)}.`,
      value: dollars(m.netThisMonthCents), href, weight: 60, tone: 'flag',
    })
  } else if (m.netThisMonthCents > m.netLastMonthCents && m.netThisMonthCents > 0) {
    push({
      sentence: `${m.monthName} net is ${dollars(m.netThisMonthCents)} so far, already past all of ${m.lastMonthName} (${dollars(m.netLastMonthCents)}).`,
      value: dollars(m.netThisMonthCents), href, weight: 15, tone: 'note',
    })
  }

  if (m.stopped7d === null) missing.push('who stopped paying')
  else if (m.stopped7d.length > 0) {
    const n = m.stopped7d.length
    push({ sentence: `${nameList(m.stopped7d.map((s) => s.name))} stopped paying in the last 7 days.`, value: `${n}`, href, weight: 90, tone: 'flag' })
  }

  if (m.disputes7d === null || m.failed7d === null) missing.push('failed payments and disputes')
  if (m.disputes7d !== null && m.disputes7d > 0) {
    push({ sentence: `${plural(m.disputes7d, 'payment')} ${isAre(m.disputes7d)} being disputed, opened in the last 7 days.`, value: `${m.disputes7d}`, href, weight: 95, tone: 'flag' })
  }
  if (m.failed7d !== null && m.failed7d > 0) {
    push({ sentence: `${plural(m.failed7d, 'payment')} failed in the last 7 days.`, value: `${m.failed7d}`, href, weight: 70, tone: 'flag' })
  }
}

function hostItems(h: HostsAgendaIn, push: Push): void {
  const href = AREA.hosts.href
  if (h.weekly < h.target) {
    push({ sentence: `${h.weekly} of ${h.target} outside hosts ${h.weekly === 1 ? 'gets' : 'get'} weekly RSVPs.`, value: `${h.weekly} of ${h.target}`, href: `${href}?show=getting`, weight: 65, tone: 'flag' })
  }
  if (h.atZeroThisWeek.length > 0) {
    const n = h.atZeroThisWeek.length
    push({
      sentence: `${plural(n, 'host')} ${hasHave(n)} an event in the next 7 days and no RSVPs: ${nameList(h.atZeroThisWeek.map((r) => r.name))}.`,
      value: `${n}`, href: `${href}?show=zero`, weight: 75, tone: 'flag',
    })
  }
  if (h.newSpacesNoEvent > 0) {
    push({ sentence: `${plural(h.newSpacesNoEvent, 'new Space')} ${hasHave(h.newSpacesNoEvent)} no event yet.`, value: `${h.newSpacesNoEvent}`, href: `${href}?show=no-upcoming`, weight: 45, tone: 'flag' })
  }
}

function growthItems(g: GrowthAgendaIn, push: Push, missing: string[]): void {
  if (g.accounts) trendItem(push, g.accounts, { one: 'new account', many: 'new accounts', href: '/admin/activity?show=people', weight: 50 })
  else missing.push('new accounts')
  if (g.rsvps) trendItem(push, g.rsvps, { one: 'RSVP', many: 'RSVPs', href: '/admin/activity?show=people', weight: 70 })
  else missing.push('RSVPs')
  if (g.spaces) trendItem(push, g.spaces, { one: 'new Space', many: 'new Spaces', href: '/admin/spaces', weight: 40 })
  else missing.push('new Spaces')

  if (g.eventsNext7 === null || g.eventsNext7WithRsvps === null) missing.push('events in the next 7 days')
  else if (g.eventsNext7 === 0) {
    push({ sentence: 'No events are on the calendar for the next 7 days.', value: '0', href: '/admin/events', weight: 60, tone: 'flag' })
  } else if (g.eventsNext7WithRsvps < g.eventsNext7) {
    const none = g.eventsNext7WithRsvps === 0
    push({
      sentence: `${plural(g.eventsNext7, 'event')} ${isAre(g.eventsNext7)} coming up in the next 7 days and ${none ? 'none' : `only ${g.eventsNext7WithRsvps}`} ${none || g.eventsNext7WithRsvps !== 1 ? 'have' : 'has'} an RSVP.`,
      value: `${g.eventsNext7WithRsvps} of ${g.eventsNext7}`, href: '/admin/events', weight: none ? 72 : 48, tone: 'flag',
    })
  }
}

function pipelineItems(p: PipelineAgendaIn, push: Push, missing: string[]): void {
  const href = AREA.pipeline.href
  if (p.followUpsDue === null) missing.push('Deal follow-ups')
  else if (p.followUpsDue > 0) {
    const on = p.dealsWithFollowUpsDue ? ` on ${plural(p.dealsWithFollowUpsDue, 'Deal')}` : ''
    push({ sentence: `${plural(p.followUpsDue, 'follow-up')}${on} ${isAre(p.followUpsDue)} due or overdue.`, value: `${p.followUpsDue}`, href, weight: 68, tone: 'flag' })
  }
  if (p.walkthroughsThisWeek === null) missing.push('walkthroughs')
  else if (p.walkthroughsThisWeek === 0) {
    push({ sentence: 'No walkthroughs are booked this week.', value: '0', href, weight: 42, tone: 'flag' })
  } else {
    push({ sentence: `${plural(p.walkthroughsThisWeek, 'walkthrough')} ${isAre(p.walkthroughsThisWeek)} booked this week.`, value: `${p.walkthroughsThisWeek}`, href, weight: 35, tone: 'note' })
  }
}

function supportItems(s: SupportAgendaIn, now: number, push: Push): void {
  if (s.open <= 0) return
  const waited = daysBetween(s.oldestAt, now)
  const oldest = waited === null ? '' : waited === 0 ? ' The oldest came in today.' : ` The oldest has waited ${plural(waited, 'day')}.`
  push({ sentence: `${plural(s.open, 'support ticket')} ${isAre(s.open)} open.${oldest}`, value: `${s.open}`, href: AREA.support.href, weight: waited !== null && waited >= 3 ? 78 : 52, tone: 'flag' })
}

function siteItems(s: SiteAgendaIn, push: Push): void {
  const n = s.fixToday.length
  if (n === 0) return
  push({ sentence: `Site Watch says fix today: ${nameList(s.fixToday.map((f) => f.title), 2)}.`, value: `${n}`, href: AREA.site.href, weight: 85, tone: 'flag' })
}

function teamItems(t: TeamAgendaIn, push: Push): void {
  if (t.overdueTodos <= 0) return
  push({ sentence: `${plural(t.overdueTodos, 'to-do')} across the team ${isAre(t.overdueTodos)} overdue.`, value: `${t.overdueTodos}`, href: AREA.team.href, weight: 58, tone: 'flag' })
}

function carriedItems(c: CarriedAgendaIn, push: Push): void {
  if (c.open <= 0) return
  const late = c.overdue > 0 ? ` ${c.overdue === c.open ? (c.open === 1 ? 'It is' : 'All of them are') : `${c.overdue} ${isAre(c.overdue)}`} past the due date.` : ''
  push({
    sentence: `${plural(c.open, 'action item')} from earlier check-ins ${isAre(c.open)} not done.${late}`,
    value: `${c.open}`, href: AREA.carried.href, weight: c.overdue > 0 ? 74 : 62, tone: 'flag',
  })
}

function goalItems(g: GoalsAgendaIn, push: Push): void {
  if (g.offTrack <= 0) return
  const named = g.names?.length ? `: ${nameList(g.names)}` : ''
  push({ sentence: `${g.offTrack} of ${plural(g.total, 'goal')} ${isAre(g.offTrack)} off track${named}.`, value: `${g.offTrack} of ${g.total}`, href: g.href, weight: 66, tone: 'flag' })
}

const STATE_RANK: Record<AgendaState, number> = { flagged: 0, noted: 1, quiet: 2, unavailable: 3 }

/** The agenda for the week, from the numbers. PURE. */
export function buildAgenda(input: AgendaInput): Agenda {
  const sections: AgendaSection[] = []

  const area = <T>(key: AgendaArea, data: T | null | undefined, fill: (data: T, push: Push, missing: string[]) => void, href?: string) => {
    if (data === undefined) return
    const meta = AREA[key]
    const section: AgendaSection = { area: key, title: meta.title, href: href ?? meta.href, state: 'unavailable', items: [], missing: [] }
    if (data !== null) {
      fill(data, (item) => section.items.push({ ...item, area: key, weight: Math.max(0, Math.min(100, Math.round(item.weight))) }), section.missing)
      section.items.sort((a, b) => b.weight - a.weight)
      section.state = section.items.some((i) => i.tone === 'flag') ? 'flagged' : section.items.length > 0 ? 'noted' : 'quiet'
    }
    sections.push(section)
  }

  area('money', input.money, (d, push, missing) => moneyItems(d, input.previous, push, missing))
  area('hosts', input.hosts, (d, push) => hostItems(d, push))
  area('growth', input.growth, (d, push, missing) => growthItems(d, push, missing))
  area('pipeline', input.pipeline, (d, push, missing) => pipelineItems(d, push, missing))
  area('support', input.support, (d, push) => supportItems(d, input.now, push))
  area('site', input.site, (d, push) => siteItems(d, push))
  area('team', input.team, (d, push) => teamItems(d, push))
  area('carried', input.carried, (d, push) => carriedItems(d, push))
  area('goals', input.goals, (d, push) => goalItems(d, push), input.goals?.href)

  const top = (s: AgendaSection) => s.items[0]?.weight ?? 0
  sections.sort(
    (a, b) => STATE_RANK[a.state] - STATE_RANK[b.state] || top(b) - top(a) || AREA_ORDER.indexOf(a.area) - AREA_ORDER.indexOf(b.area),
  )

  const items = sections.flatMap((s) => s.items)
  return { sections, agendaCount: items.length, flaggedCount: items.filter((i) => i.tone === 'flag').length }
}

/** Every agenda item as one list, heaviest first: the order to talk in. */
export function agendaItems(agenda: Agenda): AgendaItem[] {
  return agenda.sections.flatMap((s) => s.items).sort((a, b) => b.weight - a.weight)
}

// ── 3. The record ───────────────────────────────────────────────────────────────────────────────

const MAX_LIST_ITEMS = 12
const MAX_LINE_CHARS = 300
export const MAX_NOTES_CHARS = 8000
export const MAX_ACTION_ITEMS = 40
export const MAX_ITEM_CHARS = 500
/** Blank rows the form offers for new action items on each save. */
export const NEW_ITEM_ROWS = 3

/** One of the three short lists, from a text box with one line each. Bullets and blank lines are dropped. */
export function cleanList(raw: unknown): string[] {
  if (typeof raw !== 'string') return []
  return raw
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim().slice(0, MAX_LINE_CHARS))
    .filter(Boolean)
    .slice(0, MAX_LIST_ITEMS)
}

export interface ActionItem {
  id: string
  /** The Monday of the check-in this item was written in. */
  weekStart: string
  body: string
  ownerId: string | null
  /** YYYY-MM-DD. */
  dueOn: string | null
  doneAt: string | null
}

/** Not done, and written in a check-in before `weekStart`. Oldest week first. */
export function carriedOver(items: readonly ActionItem[], weekStart: string): ActionItem[] {
  return items.filter((i) => !i.doneAt && i.weekStart < weekStart).sort((a, b) => a.weekStart.localeCompare(b.weekStart))
}

/** Open, and past its due date on `today`. */
export const isOverdue = (item: Pick<ActionItem, 'doneAt' | 'dueOn'>, today: string): boolean => !item.doneAt && !!item.dueOn && item.dueOn < today

/** What the form says about one action item that is already saved. */
export interface ItemEdit {
  id: string
  body: string
  ownerId: string | null
  dueOn: string | null
  done: boolean
}

export interface ItemDraft {
  body: string
  ownerId: string | null
  dueOn: string | null
}

interface ItemChanges {
  update: { id: string; body: string; ownerId: string | null; dueOn: string | null; doneAt: string | null; doneChanged: boolean }[]
  /** Saved items whose text was cleared. */
  remove: string[]
  insert: ItemDraft[]
}

const cleanDay = (v: string | null): string | null => (v && DAY_RE.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) ? v : null)

/**
 * What to write for the action items, from what the form sent and what is saved. Only items the page was
 * allowed to show (`saved`) can be changed, an owner must be someone on the list, clearing an item's text
 * removes it, and ticking it done stamps `nowIso` once (an item already done keeps its first date). PURE.
 */
export function planItemChanges(input: {
  saved: readonly ActionItem[]
  edits: readonly ItemEdit[]
  drafts: readonly ItemDraft[]
  ownerIds: ReadonlySet<string>
  nowIso: string
}): ItemChanges {
  const owner = (id: string | null) => (id && input.ownerIds.has(id) ? id : null)
  const byId = new Map(input.saved.map((i) => [i.id, i]))
  const out: ItemChanges = { update: [], remove: [], insert: [] }
  const seen = new Set<string>()
  for (const e of input.edits) {
    const was = byId.get(e.id)
    if (!was || seen.has(e.id)) continue
    seen.add(e.id)
    const body = e.body.trim().slice(0, MAX_ITEM_CHARS)
    if (!body) {
      out.remove.push(e.id)
      continue
    }
    const ownerId = e.ownerId === was.ownerId ? was.ownerId : owner(e.ownerId)
    const dueOn = cleanDay(e.dueOn)
    const doneAt = e.done ? (was.doneAt ?? input.nowIso) : null
    const doneChanged = !!was.doneAt !== e.done
    if (body !== was.body || ownerId !== was.ownerId || dueOn !== was.dueOn || doneChanged) {
      out.update.push({ id: e.id, body, ownerId, dueOn, doneAt, doneChanged })
    }
  }
  const room = Math.max(0, MAX_ACTION_ITEMS - (input.saved.length - out.remove.length))
  for (const d of input.drafts) {
    const body = d.body.trim().slice(0, MAX_ITEM_CHARS)
    if (!body || out.insert.length >= room) continue
    out.insert.push({ body, ownerId: owner(d.ownerId), dueOn: cleanDay(d.dueOn) })
  }
  return out
}

export interface PastCheckIn {
  weekStart: string
  attendees: string[]
  open: number
  done: number
}

/** The list of past check-ins, newest first, with who was there and how its action items stand. PURE. */
export function summarizePast(
  weeks: readonly { weekStart: string; attendeeIds: readonly string[] }[],
  items: readonly Pick<ActionItem, 'weekStart' | 'doneAt'>[],
  nameOf: (id: string) => string | null,
): PastCheckIn[] {
  return [...weeks]
    .sort((a, b) => b.weekStart.localeCompare(a.weekStart))
    .map((w) => {
      const mine = items.filter((i) => i.weekStart === w.weekStart)
      const done = mine.filter((i) => !!i.doneAt).length
      return { weekStart: w.weekStart, attendees: w.attendeeIds.map(nameOf).filter((n): n is string => !!n), open: mine.length - done, done }
    })
}

// ── 4. The snapshot ─────────────────────────────────────────────────────────────────────────────

/** The headline numbers as they stood when a check-in was saved. Null means it could not be read then. */
export interface CheckInSnapshot {
  mrrCents: number | null
  payingCount: number | null
  weeklyHosts: number | null
  /** New accounts and RSVPs in the 7 days before it was saved. */
  newAccounts: number | null
  rsvps: number | null
  takenAt: string | null
}

const SNAPSHOT_KEYS = ['mrrCents', 'payingCount', 'weeklyHosts', 'newAccounts', 'rsvps'] as const
export type SnapshotKey = (typeof SNAPSHOT_KEYS)[number]

const SNAPSHOT_LABEL: Record<SnapshotKey, string> = {
  mrrCents: 'Monthly recurring revenue',
  payingCount: 'Paying accounts',
  weeklyHosts: 'Hosts with weekly RSVPs',
  newAccounts: 'New accounts, 7 days',
  rsvps: 'RSVPs, 7 days',
}

const wholeOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : null)

/** A saved snapshot, read back. Null when it holds no number at all (a record saved before any could be read). */
export function parseSnapshot(raw: unknown): CheckInSnapshot | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const r = raw as Record<string, unknown>
  const snap: CheckInSnapshot = {
    mrrCents: wholeOrNull(r.mrrCents),
    payingCount: wholeOrNull(r.payingCount),
    weeklyHosts: wholeOrNull(r.weeklyHosts),
    newAccounts: wholeOrNull(r.newAccounts),
    rsvps: wholeOrNull(r.rsvps),
    takenAt: typeof r.takenAt === 'string' && Number.isFinite(Date.parse(r.takenAt)) ? r.takenAt : null,
  }
  return SNAPSHOT_KEYS.some((k) => snap[k] !== null) ? snap : null
}

/** The snapshot to save: today's numbers, keeping an earlier saved number wherever today's could not be
 *  read, so one bad read on a second save never wipes a good number. PURE. */
export function mergeSnapshot(fresh: CheckInSnapshot, saved: CheckInSnapshot | null): CheckInSnapshot {
  const out: CheckInSnapshot = { ...fresh }
  for (const k of SNAPSHOT_KEYS) out[k] = fresh[k] ?? saved?.[k] ?? null
  return out
}

interface HeadlineStat {
  key: SnapshotKey
  label: string
  /** Null: not available. */
  value: number | null
  /** The change since the week before. Null when either side is missing. */
  delta: number | null
}

/** The headline numbers with their change from the week before. PURE. */
export function headlineStats(current: CheckInSnapshot | null, previous: CheckInSnapshot | null): HeadlineStat[] {
  return SNAPSHOT_KEYS.map((key) => {
    const value = current?.[key] ?? null
    const before = previous?.[key] ?? null
    return { key, label: SNAPSHOT_LABEL[key], value, delta: value !== null && before !== null ? value - before : null }
  })
}

/** A headline number in words: money for MRR, a plain count for the rest. */
export function headlineValue(key: SnapshotKey, value: number | null): string {
  if (value === null) return 'Not available'
  return key === 'mrrCents' ? tileDollars(value) : `${value}`
}

/** "+$40", "-2", "No change". */
export function headlineDelta(key: SnapshotKey, delta: number): string {
  if (delta === 0) return 'No change'
  const size = key === 'mrrCents' ? dollars(Math.abs(delta)) : `${Math.abs(delta)}`
  return `${delta > 0 ? '+' : '-'}${size}`
}

// ── The dashboard card ──────────────────────────────────────────────────────────────────────────

export interface CheckInSummary {
  /** The Monday of the current week. */
  weekStart: string
  /** Agenda items this week, and how many of them need talking about. Null when not available. */
  agendaCount: number | null
  flaggedCount: number | null
  /** Action items not done, across every check-in. Null when check-ins are not saved yet or unreadable. */
  openActionItems: number | null
  /** The Monday of the newest saved check-in. */
  lastCheckInWeek: string | null
  /** False when no part of the agenda could be read. */
  available: boolean
  href: typeof CHECK_IN_HREF
}
