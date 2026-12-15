// SAVED VIEWS, the pure half (owner 2026-12-15: "I want to be able to see different views"). A saved view
// is a name over the address a work screen already reads: its layout, its type chip and the view bar's
// Group, who, status and Sort. So saving a view stores nothing a link could not carry, and opening one is
// going to that link. Rows live in space_work_views (20270350020000). No React, no Supabase.

/** The screens that keep views. One table, one column: `screen`. */
export const WORK_VIEW_SCREENS = ['projects', 'todos', 'calendar', 'mywork'] as const
export type WorkViewScreen = (typeof WORK_VIEW_SCREENS)[number]

/** The address keys a saved view may carry. An open project (`plan`, `deal`) is never part of a view. */
const VIEW_KEYS = ['view', 'kind', 'group', 'sort', 'owner', 'status', 'hide'] as const

export const SAVED_VIEW_NAME_MAX = 60
/** A screen stays readable with a short row of views; past this the oldest must go first. */
export const SAVED_VIEWS_PER_PERSON = 20

export interface SavedView {
  id: string
  name: string
  /** The address pairs, cleaned. */
  query: Record<string, string>
  shared: boolean
  mine: boolean
}

/** Only the keys a view may carry, each a short plain word. Anything else in a stored or posted config is dropped. */
export function cleanViewQuery(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  if (!raw || typeof raw !== 'object') return out
  for (const key of VIEW_KEYS) {
    const v = (raw as Record<string, unknown>)[key]
    if (typeof v === 'string' && /^[\w-]{1,64}$/.test(v)) out[key] = v
  }
  return out
}

/** The view's query as the screen's address reads it now. */
export function viewQueryFromParams(get: (key: string) => string | null | undefined): Record<string, string> {
  const raw: Record<string, unknown> = {}
  for (const key of VIEW_KEYS) raw[key] = get(key) ?? undefined
  return cleanViewQuery(raw)
}

/** A name trimmed to one line, or null when there is nothing left. */
export function cleanViewName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const name = raw.replace(/\s+/g, ' ').trim().slice(0, SAVED_VIEW_NAME_MAX)
  return name || null
}

/** One stable string per view, so two views that open the same thing compare equal whatever order they were written in. */
export function viewQueryKey(query: Record<string, string>): string {
  return VIEW_KEYS.filter((k) => query[k]).map((k) => `${k}=${query[k]}`).join('&')
}

/** The address a view opens. */
export function savedViewHref(base: string, query: Record<string, string>): string {
  const s = viewQueryKey(query)
  return s ? `${base}?${s}` : base
}

/** The views every Projects screen starts with, before anyone saves one. They are links, not rows. */
export const PROJECTS_STARTER_VIEWS: readonly { key: string; name: string; query: Record<string, string> }[] = [
  { key: 'mine', name: 'My projects', query: { owner: 'me' } },
  { key: 'overdue', name: 'Overdue', query: { status: 'overdue' } },
  { key: 'board', name: 'Board by owner', query: { view: 'board', group: 'owner' } },
  { key: 'timeline', name: 'Timeline', query: { view: 'timeline' } },
]
