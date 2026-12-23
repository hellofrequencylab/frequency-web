// THE INBOX, the pure half (LIVE-2526, hub plan 2026-11-24). One list of what needs you, sorted into
// three views the way Linear's Inbox is (Priority and Other since Sept 2026), plus the notices you
// snoozed. No IO: lib/notifications/inbox-store.ts reads the rows on the member's own session.
//
//   Priority  someone named you or handed you something: a tag, a direct message, a to-do handed over
//   Other     everything else that is still open
//   Snoozed   hidden until a time you picked; back in its view the moment that time passes
//   To-dos    not notices: the open Plan to-dos handed to you, plus the unclaimed ones on Plans you
//             own, across every Space (SCAN-1347, owner ruling 2026-11-25). The one list a Space
//             owner who is not staff has; staff also see it in the Console Work page.
//
// Archived notices (Done) leave every view. Reading a notice does not archive it: unread is a dot,
// Done is a decision.

import type { NotificationItem } from '@/lib/notifications-map'
import { isOverdue } from '@/lib/crm/tasks-core'
import { planHref, type WorkSpace, type WorkTodo } from '@/lib/work/rollup-core'

const INBOX_VIEWS = ['priority', 'other', 'snoozed', 'todos'] as const
export type InboxView = (typeof INBOX_VIEWS)[number]
export type NoticeView = Exclude<InboxView, 'todos'>

export interface InboxItem extends NotificationItem {
  snoozed_until: string | null
  archived_at: string | null
}

/** The bell types that mean "someone named you or handed you something". */
export const PRIORITY_NOTICE_TYPES = ['mention', 'direct_message', 'plan_assign', 'partner_invite', 'team_invite', 'collaborator_request', 'listing_request', 'network_event_waiting', 'chapter_leader'] as const
const PRIORITY_TYPES: ReadonlySet<string> = new Set(PRIORITY_NOTICE_TYPES)

function isPriority(n: Pick<NotificationItem, 'type'>): boolean {
  return PRIORITY_TYPES.has(n.type)
}

function isSnoozed(n: Pick<InboxItem, 'snoozed_until'>, now: Date): boolean {
  return Boolean(n.snoozed_until && Date.parse(n.snoozed_until) > now.getTime())
}

/** The rows one view shows, newest first (snoozed: soonest back first). */
export function inboxView(items: readonly InboxItem[], view: InboxView, now: Date): InboxItem[] {
  if (view === 'todos') return []
  const open = items.filter((n) => !n.archived_at)
  if (view === 'snoozed') {
    return open.filter((n) => isSnoozed(n, now)).sort((a, b) => Date.parse(a.snoozed_until!) - Date.parse(b.snoozed_until!))
  }
  return open.filter((n) => !isSnoozed(n, now) && isPriority(n) === (view === 'priority'))
}

/** How many unread rows each view holds. Snoozed counts all of its rows. The page counts in the database
 *  (inbox-store.ts countInbox); this is the same rule over rows already in hand. */
export function inboxCounts(items: readonly InboxItem[], now: Date): Record<NoticeView, number> {
  return {
    priority: inboxView(items, 'priority', now).filter((n) => !n.read_at).length,
    other: inboxView(items, 'other', now).filter((n) => !n.read_at).length,
    snoozed: inboxView(items, 'snoozed', now).length,
  }
}

export function parseInboxView(raw: unknown): InboxView {
  const v = Array.isArray(raw) ? raw[0] : raw
  return (INBOX_VIEWS as readonly string[]).includes(v as string) ? (v as InboxView) : 'priority'
}

/** How many notices one page of a view shows. */
export const INBOX_PAGE = 50

/** Where a page of a view ends: the last row's time (when it came, or when a snoozed one returns) and id. */
export interface InboxCursor { at: string; id: string }
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const AT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$/

export function noticeId(raw: unknown): string | null {
  return typeof raw === 'string' && UUID_RE.test(raw) ? raw : null
}
/** Read from a URL and written into a filter, so both halves are checked for shape. */
export function parseInboxCursor(raw: unknown): InboxCursor | null {
  const [at, id, extra] = typeof raw === 'string' ? raw.split('~') : []
  return at && AT_RE.test(at) && noticeId(id) && extra === undefined ? { at, id } : null
}

/** One address for a view, a page of it, and the notice whose Done can still be undone (`unread`: it had
 *  not been read, so Undo gives that back too). */
export function inboxPath(at: { view: InboxView; before?: InboxCursor | null; done?: { id: string; unread: boolean } | null }): string {
  const query = new URLSearchParams()
  if (at.view !== 'priority') query.set('view', at.view)
  if (at.before) query.set('before', `${at.before.at}~${at.before.id}`)
  if (at.done) query.set('done', at.done.id)
  if (at.done?.unread) query.set('unread', '1')
  const text = query.toString()
  return text ? `/inbox?${text}` : '/inbox'
}

export const SNOOZE_CHOICES = [
  { key: '3h', label: '3 hours', hours: 3 },
  { key: '1d', label: 'Tomorrow', hours: 24 },
  { key: '7d', label: 'Next week', hours: 24 * 7 },
] as const

/** The time a snooze choice ends, or null for a key that is not one of the choices. */
export function snoozeUntil(key: unknown, now: Date): string | null {
  const choice = SNOOZE_CHOICES.find((c) => c.key === key)
  return choice ? new Date(now.getTime() + choice.hours * 3_600_000).toISOString() : null
}

/** One open to-do row as the store reads it from crm_tasks. */
export interface InboxTodoRow {
  id: string
  title: string
  due_at: string | null
  space_id: string
  plan_id: string | null
}

/**
 * The To-dos view: each row once, joined to its Space and Plan, overdue first, then by due date,
 * undated last. A row whose Space did not load, or whose Plan is archived (missing from `plans`),
 * is left out, the same way the Work rollup leaves it out.
 */
export function inboxTodos(
  rows: readonly InboxTodoRow[],
  spaces: ReadonlyMap<string, WorkSpace>,
  plans: ReadonlyMap<string, string>,
  now: Date,
): WorkTodo[] {
  const seen = new Set<string>()
  const out: WorkTodo[] = []
  for (const r of rows) {
    const space = spaces.get(r.space_id)
    if (!space || seen.has(r.id)) continue
    if (r.plan_id && !plans.has(r.plan_id)) continue
    seen.add(r.id)
    out.push({
      id: r.id,
      title: r.title,
      dueAt: r.due_at,
      overdue: isOverdue({ status: 'open', dueAt: r.due_at }, now.getTime()),
      space,
      planId: r.plan_id,
      planTitle: r.plan_id ? (plans.get(r.plan_id) ?? null) : null,
      href: planHref(space.slug, r.plan_id),
    })
  }
  return out.sort((a, b) => {
    if (a.overdue !== b.overdue) return a.overdue ? -1 : 1
    if (a.dueAt && b.dueAt) return a.dueAt.localeCompare(b.dueAt)
    if (a.dueAt) return -1
    if (b.dueAt) return 1
    return a.title.localeCompare(b.title)
  })
}
