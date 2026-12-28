// ONE INBOX, PURE HALF (EMAIL-159, plan 5.1, screens S5 / S5b / S5c). Every message a Space gets, in one list
// with a source chip: email replies, site chat, contact form and event questions (all already Relay threads in
// comms_conversations), plus upcoming bookings under their own filter. No I/O, so the rules are tested alone.

export type MessageFilter = 'all' | 'waiting' | 'email' | 'chat' | 'bookings'

export const MESSAGE_FILTERS: readonly { value: MessageFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'waiting', label: 'Waiting' },
  { value: 'email', label: 'Email' },
  { value: 'chat', label: 'Chat' },
  { value: 'bookings', label: 'Bookings' },
]

export type MessageKind = 'email' | 'chat' | 'form' | 'question' | 'message' | 'booking'

export const MESSAGE_KIND_LABEL: Record<MessageKind, string> = {
  email: 'Email reply',
  chat: 'Site chat',
  form: 'Contact form',
  question: 'Question',
  message: 'Message',
  booking: 'Booking',
}

export interface MessageThreadInput {
  id: string
  channel: string
  source?: string | null
  counterpartName: string | null
  counterpartEmail: string | null
  subject: string
  snippet: string | null
  lastActivityAt: string
  awaitingReply: boolean
  status: string
}

export interface MessageBookingInput {
  id: string
  memberName: string
  serviceName: string | null
  startsAt: string
  past: boolean
}

export interface MessageRow {
  key: string
  kind: MessageKind
  name: string
  /** The line under the name: the latest words, or what was booked. */
  line: string
  at: string
  waiting: boolean
  href: string
  /** EMAIL-160: the thread id when the reply goes by email, so Vera can draft it in the list. */
  replyThreadId?: string
}

/** Which chip a Relay thread wears. Site chat is the in-app channel; a form or question says so in its source. */
export function threadKind(t: Pick<MessageThreadInput, 'channel' | 'source'>): MessageKind {
  if (t.source === 'contact_form') return 'form'
  if (t.source === 'concierge' || t.source === 'event' || t.source === 'marketplace' || t.source === 'partner') return 'question'
  if (t.channel === 'in_app') return 'chat'
  if (t.channel === 'email') return 'email'
  return 'message'
}

/** Build the rows: threads newest first (closed ones drop off once answered), then upcoming bookings. Pure. */
export function buildMessageRows(
  threadsBase: string,
  bookingsHref: string,
  threads: readonly MessageThreadInput[],
  bookings: readonly MessageBookingInput[],
  /** EMAIL-219: where a thread opens, when not the full inbox's ?id= (the Email app's /email/messages/<id>). */
  threadHref?: (id: string) => string,
): MessageRow[] {
  const rows: MessageRow[] = threads
    .filter((t) => t.status !== 'closed' || t.awaitingReply)
    .map((t) => ({
      key: `t-${t.id}`,
      ...(t.channel === 'email' ? { replyThreadId: t.id } : {}),
      kind: threadKind(t),
      name: t.counterpartName || t.counterpartEmail || 'Website visitor',
      line: (t.snippet || t.subject || '').trim() || 'No words yet',
      at: t.lastActivityAt,
      waiting: t.awaitingReply,
      href: threadHref ? threadHref(t.id) : `${threadsBase}?id=${encodeURIComponent(t.id)}`,
    }))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
  const upcoming = bookings
    .filter((b) => !b.past)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
    .map((b) => ({
      key: `b-${b.id}`,
      kind: 'booking' as const,
      name: b.memberName || 'Someone',
      line: b.serviceName ? `Booked. ${b.serviceName}` : 'Booked',
      at: b.startsAt,
      waiting: false,
      href: bookingsHref,
    }))
  return [...rows, ...upcoming]
}

/** The rows a filter shows. Bookings appear only under Bookings, so All reads as conversations. Pure. */
export function filterMessages(rows: readonly MessageRow[], filter: MessageFilter): MessageRow[] {
  switch (filter) {
    case 'waiting':
      return rows.filter((r) => r.waiting)
    case 'email':
      return rows.filter((r) => r.kind === 'email' || r.kind === 'form')
    case 'chat':
      return rows.filter((r) => r.kind === 'chat' || r.kind === 'question' || r.kind === 'message')
    case 'bookings':
      return rows.filter((r) => r.kind === 'booking')
    default:
      return rows.filter((r) => r.kind !== 'booking')
  }
}

/** "3 waiting for you" or "Nothing waiting". Pure. */
export function waitingLine(rows: readonly MessageRow[]): string {
  const n = rows.filter((r) => r.waiting).length
  return n === 0 ? 'Nothing waiting' : `${n.toLocaleString()} waiting for you`
}
