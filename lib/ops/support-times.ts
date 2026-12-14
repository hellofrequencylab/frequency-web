// SUPPORT RESPONSE TIMES, THE READS (LIVE-3746), for the block at the top of /admin/support.
//
// Two reads, both of tables the support desk already writes (lib/support/store.ts), and no write:
//
//   support_tickets            every ticket that is open, or was created or resolved in the last 90 days
//   support_ticket_messages    the public staff replies on those tickets, to find each one's first
//
// The first reply is DERIVED from the message thread, so it is known for every ticket ever filed, old
// ones included, and no new column is needed. The rules are in support-times-core.ts.
//
// A read that fails, or one too long to finish, is `available: false` with null numbers: a response time
// is never shown as 0 because it could not be read.
//
// Server-only, service-role, like the support store itself. The support page gates before calling.

import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { FIRST_REPLY_TARGET_HOURS, SUPPORT_HREF, buildSupportTimes, firstReplies, type SupportTimes, type TicketTimes } from './support-times-core'

type Row = Record<string, unknown>
type Res = { data: Row[] | null; error: { message?: string } | null }
interface Query extends PromiseLike<Res> {
  select: (cols: string) => Query
  eq: (k: string, v: unknown) => Query
  in: (k: string, v: readonly string[]) => Query
  or: (filter: string) => Query
  order: (k: string, o: { ascending: boolean }) => Query
  limit: (n: number) => Query
}
type Db = { from: (table: string) => Query }

/** The API caps one read at 1,000 rows. A full page means there may be more, so the read is not trusted. */
const PAGE = 1000
const ID_CHUNK = 100
const WINDOW_DAYS = 90

async function rows(q: Query): Promise<Row[]> {
  const { data, error } = await q
  if (error) throw new Error(error.message ?? 'read failed')
  const found = data ?? []
  if (found.length >= PAGE) throw new Error('more rows than one read returns')
  return found
}

async function readTickets(now: Date): Promise<TicketTimes[]> {
  const db = createAdminClient() as unknown as Db
  const since = new Date(now.getTime() - WINDOW_DAYS * 86_400_000).toISOString()
  const tickets = await rows(
    db.from('support_tickets').select('id, ref, status, created_at, resolved_at').or(`status.in.(open,in_progress,waiting),created_at.gte.${since},resolved_at.gte.${since}`).order('created_at', { ascending: false }).limit(PAGE),
  )
  const ids = tickets.map((t) => String(t.id))
  const messages: Row[] = []
  for (let i = 0; i < ids.length; i += ID_CHUNK) {
    messages.push(
      ...(await rows(
        db.from('support_ticket_messages').select('ticket_id, author_kind, is_internal, created_at').in('ticket_id', ids.slice(i, i + ID_CHUNK)).eq('author_kind', 'staff').eq('is_internal', false).order('created_at', { ascending: true }).limit(PAGE),
      )),
    )
  }
  const first = firstReplies(messages.map((m) => ({ ticketId: String(m.ticket_id), authorKind: String(m.author_kind), isInternal: m.is_internal === true, createdAt: String(m.created_at) })))
  return tickets.map((t) => ({
    id: String(t.id),
    ref: Number(t.ref),
    status: String(t.status),
    createdAt: String(t.created_at),
    resolvedAt: typeof t.resolved_at === 'string' ? t.resolved_at : null,
    firstReplyAt: first.get(String(t.id)) ?? null,
  }))
}

/** The response-time block for /admin/support, or null when the tickets could not be read. Never throws. */
export async function loadSupportTimes(now: Date = new Date()): Promise<SupportTimes | null> {
  try {
    return buildSupportTimes(await readTickets(now), now)
  } catch (err) {
    console.error('[support-times] tickets unreadable:', err instanceof Error ? err.message : err)
    return null
  }
}

interface SupportTimesSummary {
  /** Tickets that are open, in progress or waiting. */
  open: number | null
  /** How long the oldest open ticket has waited, in hours. Null when none is open. */
  oldestOpenHours: number | null
  /** Median hours to the first staff reply, over tickets created in the last 30 days. Null when none was replied to. */
  medianFirstReplyHours30d: number | null
  /** Open tickets with no reply after the target. */
  overdueFirstReply: number | null
  targetHours: typeof FIRST_REPLY_TARGET_HOURS
  available: boolean
  href: typeof SUPPORT_HREF
}

/** The numbers a dashboard card needs, and where the full page is. Never throws, never a made-up zero. */
export async function loadSupportTimesSummary(now: Date = new Date()): Promise<SupportTimesSummary> {
  const times = await loadSupportTimes(now)
  if (!times) return { open: null, oldestOpenHours: null, medianFirstReplyHours30d: null, overdueFirstReply: null, targetHours: FIRST_REPLY_TARGET_HOURS, available: false, href: SUPPORT_HREF }
  return {
    open: times.open,
    oldestOpenHours: times.oldestOpen?.hours ?? null,
    medianFirstReplyHours30d: times.last30.medianFirstReplyHours,
    overdueFirstReply: times.overdue.length,
    targetHours: FIRST_REPLY_TARGET_HOURS,
    available: true,
    href: SUPPORT_HREF,
  }
}
