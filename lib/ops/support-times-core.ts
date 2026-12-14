// SUPPORT RESPONSE TIMES, THE RULES (LIVE-3746): how fast a support ticket gets its first reply and how
// long it takes to resolve, pure and tested.
//
// The COO owns "support and help desk". The support page listed tickets and showed no response time.
// Every time here comes from data the tickets already carry, so nothing new is recorded:
//
//   Created       support_tickets.created_at.
//   First reply   The earliest message on the ticket written by staff that the member can see
//                 (support_ticket_messages: author_kind 'staff', is_internal false). An internal note is
//                 not a reply, and neither is an answer from Vera: the number is how long a person took.
//   Resolved      support_tickets.resolved_at, set when a ticket is marked resolved or closed and cleared
//                 when the member writes again.
//   Open          Status open, in progress or waiting.
//   The target    A first reply within 24 hours, around the clock (no working hours). An open ticket
//                 with no reply after that is past the target.
//   Windows       Tickets created in the last 30 and 90 days, for the first reply. Tickets resolved in
//                 the last 30 and 90 days, for the time to resolve.
//   Never a zero  A median over no tickets is null and reads "no replies yet", not 0 hours.
//
// Client-safe: no server imports.

export const SUPPORT_HREF = '/admin/support'
/** The target for a first reply, in hours. Around the clock: weekends and nights count. */
export const FIRST_REPLY_TARGET_HOURS = 24

const OPEN = ['open', 'in_progress', 'waiting']
const HOUR_MS = 3_600_000
const DAY_MS = 24 * HOUR_MS

export interface TicketTimes {
  id: string
  ref: number
  status: string
  createdAt: string
  resolvedAt: string | null
  /** When staff first replied where the member can see it. Null when nobody has. */
  firstReplyAt: string | null
}

interface StaffMessage {
  ticketId: string
  authorKind: string
  isInternal: boolean
  createdAt: string
}

/** The first public staff reply per ticket. Internal notes and anything not written by staff are skipped. PURE. */
export function firstReplies(messages: readonly StaffMessage[]): Map<string, string> {
  const first = new Map<string, string>()
  for (const m of messages) {
    if (m.authorKind !== 'staff' || m.isInternal) continue
    const seen = first.get(m.ticketId)
    if (!seen || Date.parse(m.createdAt) < Date.parse(seen)) first.set(m.ticketId, m.createdAt)
  }
  return first
}

/** The middle value. Null for an empty list, never 0. PURE. */
export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2
}

const hoursBetween = (from: string, to: string | number): number => Math.max(0, ((typeof to === 'number' ? to : Date.parse(to)) - Date.parse(from)) / HOUR_MS)

interface WindowStats {
  days: number
  /** Tickets created in the window. */
  created: number
  /** Of those, the ones staff replied to. */
  replied: number
  medianFirstReplyHours: number | null
  slowestFirstReplyHours: number | null
  /** Created in the window and resolved or closed with no reply a member could see. */
  closedWithoutReply: number
  /** Tickets resolved in the window. */
  resolved: number
  medianResolveHours: number | null
}

function windowStats(tickets: readonly TicketTimes[], nowMs: number, days: number): WindowStats {
  const since = nowMs - days * DAY_MS
  const created = tickets.filter((t) => Date.parse(t.createdAt) >= since)
  const replies = created.filter((t) => t.firstReplyAt).map((t) => hoursBetween(t.createdAt, t.firstReplyAt!))
  const resolved = tickets.filter((t) => t.resolvedAt && Date.parse(t.resolvedAt) >= since)
  return {
    days,
    created: created.length,
    replied: replies.length,
    medianFirstReplyHours: median(replies),
    slowestFirstReplyHours: replies.length ? Math.max(...replies) : null,
    closedWithoutReply: created.filter((t) => !t.firstReplyAt && !OPEN.includes(t.status)).length,
    resolved: resolved.length,
    medianResolveHours: median(resolved.map((t) => hoursBetween(t.createdAt, t.resolvedAt!))),
  }
}

export interface SupportTimes {
  open: number
  /** The open ticket that has waited longest, by when it was filed. Null when none is open. */
  oldestOpen: { id: string; ref: number; hours: number } | null
  /** Open tickets with no reply from staff yet. */
  awaitingFirstReply: number
  /** Of those, the ones older than the target. Oldest first. */
  overdue: { id: string; ref: number; hours: number }[]
  last30: WindowStats
  last90: WindowStats
  targetHours: typeof FIRST_REPLY_TARGET_HOURS
}

/** Every number in the response-time block, from the tickets and their first replies. PURE. */
export function buildSupportTimes(tickets: readonly TicketTimes[], now: Date): SupportTimes {
  const nowMs = now.getTime()
  const open = tickets
    .filter((t) => OPEN.includes(t.status))
    .map((t) => ({ id: t.id, ref: t.ref, hours: hoursBetween(t.createdAt, nowMs), replied: !!t.firstReplyAt }))
    .sort((a, b) => b.hours - a.hours)
  const awaiting = open.filter((t) => !t.replied)
  const pick = ({ id, ref, hours }: (typeof open)[number]) => ({ id, ref, hours })
  return {
    open: open.length,
    oldestOpen: open[0] ? pick(open[0]) : null,
    awaitingFirstReply: awaiting.length,
    overdue: awaiting.filter((t) => t.hours > FIRST_REPLY_TARGET_HOURS).map(pick),
    last30: windowStats(tickets, nowMs, 30),
    last90: windowStats(tickets, nowMs, 90),
    targetHours: FIRST_REPLY_TARGET_HOURS,
  }
}

/** A length of time in words: "under an hour", "5 hours", "3 days". PURE. */
export function ageWords(hours: number): string {
  if (hours < 1) return 'under an hour'
  if (hours < 48) {
    const h = Math.round(hours)
    return h === 1 ? '1 hour' : `${h} hours`
  }
  return `${Math.round(hours / 24)} days`
}
