import { KINDS } from './kinds'
import type { PlannerData, PlannerLayer } from './types'

// THE CALENDAR SUITE'S OWN STATE VOCABULARY: the three view tabs, the four ways the calendar draws and
// the key that opens each, the four Show tiles, the count each tile carries, and the remembered view.
// Pure. The shell reads it; nothing in here touches the DOM.

/** Every way the calendar draws. Day opens by tapping a date. The Plans tab and its List, Board and
 *  Timeline layouts left the calendar for the Plans place (SCAN-1397, ADR-1994): a calendar shows time. */
export type SuiteView = 'day' | 'week' | 'month' | 'agenda'
const ALL_VIEWS: readonly SuiteView[] = ['day', 'week', 'month', 'agenda']

/** The ranges of time the calendar shows as views of their own: Month, Week and Agenda (SCAN-1397). */
export const SUITE_VIEWS = ['month', 'week', 'agenda'] as const
/** The tabs the calendar header offers: those three, with Day after Week. Day was only reached by tapping a
 *  date in Week; it is a tab of its own since the owner asked for a detailed day view (2026-12-15). */
export const SUITE_TABS = ['month', 'week', 'day', 'agenda'] as const
export type SuiteTab = (typeof SUITE_TABS)[number]

export const SUITE_TAB_LABEL: Record<SuiteTab, string> = {
  month: 'Month',
  week: 'Week',
  day: 'Day',
  agenda: 'Agenda',
}

/** The tab a view sits under. Every view is its own tab now that Day has one. */
export function tabOf(view: SuiteView): SuiteTab {
  return view
}

const KEY_VIEW: Record<string, SuiteView> = {
  d: 'day',
  w: 'week',
  m: 'month',
  a: 'agenda',
}

/** The words a link or an old cookie may still carry for the Plans views that moved out (the old Plans,
 *  Workflow, Board, List and Timeline tabs). They open on Month: Plans are a place of their own now. */
const MOVED_TO_PLANS = new Set(['plans', 'workflow', 'board', 'list', 'timeline'])

/** A remembered view, from the cookie or the link. Reads the old tab words too (Calendar and Admin are
 *  Month, and every old Plans word opens Month); Guest was never an operator view, so it is nothing here. */
export function parseSuiteView(raw: string | string[] | null | undefined): SuiteView | null {
  const value = Array.isArray(raw) ? raw[0] : raw
  if (!value) return null
  if (value === 'admin' || MOVED_TO_PLANS.has(value)) return 'month'
  return (ALL_VIEWS as readonly string[]).includes(value) ? (value as SuiteView) : null
}

/** What opens first: the link, else the remembered view, else Month (Agenda under 720px). */
export function resolveSuiteView(
  query: string | string[] | null | undefined,
  cookie: string | null | undefined,
  narrow: boolean,
): SuiteView {
  return parseSuiteView(query) ?? parseSuiteView(cookie) ?? (narrow ? 'agenda' : 'month')
}

type SuiteKeyAction =
  | { type: 'view'; view: SuiteView }
  | { type: 'today' }
  | { type: 'page'; delta: -1 | 1 }
  | { type: 'pencil' }
  | { type: 'ask' }
  | { type: 'escape' }

/** What a keypress means to the calendar, or null to let it through. Keys with a modifier are the
 *  browser's, and a key typed into a field, or while a sheet holds focus, is the person's. */
export function suiteKeyAction(e: {
  key: string
  ctrlKey?: boolean
  metaKey?: boolean
  altKey?: boolean
  /** The focused element's tag, upper case, or null. */
  targetTag?: string | null
  targetEditable?: boolean
  /** True while a sheet or dialog is open over the calendar. */
  inSheet?: boolean
}): SuiteKeyAction | null {
  if (e.key === 'Escape') return { type: 'escape' }
  if (e.ctrlKey || e.metaKey || e.altKey) return null
  if (e.inSheet || e.targetEditable) return null
  const tag = e.targetTag ?? ''
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return null
  if (e.key === 'ArrowLeft') return { type: 'page', delta: -1 }
  if (e.key === 'ArrowRight') return { type: 'page', delta: 1 }
  const k = e.key.length === 1 ? e.key.toLowerCase() : ''
  if (k === 't') return { type: 'today' }
  if (k === 'p') return { type: 'pencil' }
  if (e.key === '/') return { type: 'ask' }
  return KEY_VIEW[k] ? { type: 'view', view: KEY_VIEW[k] } : null
}

interface LayerDef {
  key: PlannerLayer
  label: string
  /** Icon id in the Frequency sprite. */
  icon: 'event' | 'edit' | 'door' | 'check'
}

/** The four Show tiles, in the order the rail prints them (SCAN-1454). They are the four kinds the
 *  calendar reads: an Event is public, a Pencil is not yet, Busy is time that is taken, a To-do is
 *  work with a day. A date another Space shares sits under its own kind. */
export const SUITE_LAYERS: readonly LayerDef[] = [
  { key: 'events', label: 'Events', icon: 'event' },
  { key: 'works', label: 'Pencils', icon: 'edit' },
  { key: 'busy', label: 'Busy', icon: 'door' },
  { key: 'todos', label: 'To-dos', icon: 'check' },
]

/** What each Show tile holds in one month ('YYYY-MM'). Hidden tiles still count, so a tile that is
 *  off says how much it is hiding. */
export function layerCounts(data: PlannerData, ym: string): Record<PlannerLayer, number> {
  const out: Record<PlannerLayer, number> = { events: 0, works: 0, busy: 0, todos: 0 }
  for (const it of data.items) {
    if (it.date.slice(0, 7) !== ym) continue
    out[KINDS[it.kind].layer] += 1
  }
  for (const t of data.tasks) if (t.due && t.due.slice(0, 7) === ym) out.todos += 1
  return out
}

/** The whole day count of every month in a year, for the jump panel: items and to-dos by 'YYYY-MM'. */
export function countByMonth(data: PlannerData): Map<string, number> {
  const out = new Map<string, number>()
  for (const it of data.items) {
    if (it.kind === 'cancelled') continue
    const ym = it.date.slice(0, 7)
    out.set(ym, (out.get(ym) ?? 0) + 1)
  }
  for (const t of data.tasks) {
    if (!t.due) continue
    const ym = t.due.slice(0, 7)
    out.set(ym, (out.get(ym) ?? 0) + 1)
  }
  return out
}
