// THE INBOX READS (LIVE-2526). Everything about a notice runs on the member's own session, under the
// "users read own" policy, so no recipient filter is hand-written here. The one thing that policy cannot
// reach is the person who caused a notice (profile rows are region-scoped): their public name, handle and
// picture are filled in afterwards for exactly the actors on rows the member could read, the same fields
// the bell's my_notifications function returns.
//
// Each view is filtered IN THE QUERY and paged. It used to take the newest 100 notices of every kind and
// drop the finished ones afterwards, so a busy member's older open notices vanished while the bell still
// counted them. Each failure logs first and reads as an error, never as an empty Inbox.
import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { getProfileSummaries } from '@/lib/connections/matching'
import { log } from '@/lib/log'
import { INBOX_PAGE, PRIORITY_NOTICE_TYPES, inboxView, type InboxCursor, type InboxItem, type NoticeView } from './inbox'

export type InboxLoad = { kind: 'ok'; items: InboxItem[]; next: InboxCursor | null } | { kind: 'error' }
export interface InboxTotals { views: Record<NoticeView, number>; unread: number }

const COLS = 'id, type, reference_type, reference_id, body, read_at, created_at, actor_id, snoozed_until, archived_at'
const PRIORITY = `(${PRIORITY_NOTICE_TYPES.map(t => `"${t}"`).join(',')})`
type Row = Omit<InboxItem, 'actor'> & { actor_id: string | null }

export async function loadInbox(view: NoticeView, cursor: InboxCursor | null, now: Date): Promise<InboxLoad> {
  const supabase = await createClient()
  const at = now.toISOString()
  const column = view === 'snoozed' ? 'snoozed_until' : 'created_at'
  const ascending = view === 'snoozed'
  let query = supabase.from('notifications').select(COLS).is('archived_at', null)
  if (view === 'snoozed') query = query.gt('snoozed_until', at)
  else {
    query = query.or(`snoozed_until.is.null,snoozed_until.lte."${at}"`)
    query = view === 'priority' ? query.in('type', [...PRIORITY_NOTICE_TYPES]) : query.not('type', 'in', PRIORITY)
  }
  if (cursor) {
    const past = ascending ? 'gt' : 'lt'
    query = query.or(`${column}.${past}."${cursor.at}",and(${column}.eq."${cursor.at}",id.${past}.${cursor.id})`)
  }
  const { data, error } = await query.order(column, { ascending }).order('id', { ascending }).limit(INBOX_PAGE + 1)
  if (error) {
    log.error('notifications.inbox.list_failed', { code: error.code, message: error.message })
    return { kind: 'error' }
  }
  const rows = (data ?? []) as unknown as Row[]
  const page = rows.slice(0, INBOX_PAGE)
  const actors = await actorsOf(page)
  const last = page[page.length - 1]
  return {
    kind: 'ok',
    items: inboxView(page.map(({ actor_id, ...row }) => ({ ...row, actor: actor_id ? actors.get(actor_id) ?? null : null })), view, now),
    next: rows.length > INBOX_PAGE && last ? { at: last[column] as string, id: last.id } : null,
  }
}

async function actorsOf(rows: readonly Row[]): Promise<Map<string, NonNullable<InboxItem['actor']>>> {
  const people = await getProfileSummaries(rows.flatMap(r => r.actor_id ? [r.actor_id] : []))
  return new Map([...people].map(([id, p]) => [id, { id, display_name: p.displayName ?? '', handle: p.handle ?? '', avatar_url: p.avatarUrl }]))
}

/** Unread per view, every snoozed row, and all open unread ones. Null when a count failed: the tabs then
 *  show no number rather than a zero that is not real. */
export async function countInbox(now: Date): Promise<InboxTotals | null> {
  const supabase = await createClient()
  const at = now.toISOString()
  const open = () => supabase.from('notifications').select('id', { count: 'exact', head: true }).is('archived_at', null)
  const awake = () => open().is('read_at', null).or(`snoozed_until.is.null,snoozed_until.lte."${at}"`)
  const results = await Promise.all([
    awake().in('type', [...PRIORITY_NOTICE_TYPES]), awake().not('type', 'in', PRIORITY), open().gt('snoozed_until', at), open().is('read_at', null),
  ])
  const failed = results.find(r => r.error || r.count === null)
  if (failed) {
    log.error('notifications.inbox.count_failed', { code: failed.error?.code, message: failed.error?.message })
    return null
  }
  const [priority, other, snoozed, unread] = results.map(r => r.count ?? 0)
  return { views: { priority, other, snoozed }, unread }
}

/** The notice just marked Done, for the Undo line. Null once it is open again, or was never theirs. */
export async function doneNotice(id: string | null): Promise<{ id: string; body: string | null } | null> {
  if (!id) return null
  const { data } = await (await createClient()).from('notifications').select('id, body').eq('id', id).not('archived_at', 'is', null).maybeSingle()
  return data
}
