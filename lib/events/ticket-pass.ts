// THE TICKET PASS (LIVE-4170). Every seat gets a QR a host can scan at the door.
//
// A seat is the row the roster already reads (lib/events/attendance.ts): an event_rsvps row (a member,
// a guest RSVP, a free-tier claim) or an event_tickets row (a paid or comped ticket). The pass names ONE
// seat and nothing else: the kind letter, the row id, and an HMAC over both. So:
//   - no table and no migration: the token is derived, the same seat always shows the same QR;
//   - a forged or edited token fails the HMAC and reads as "not a Frequency ticket";
//   - the token is a READ capability only. The ticket page shows the holder's own pass, and the door
//     scanner (host, cohost or staff only) is the one place a pass changes anything.
// Cancelled, refunded and waiting seats keep their token but the door refuses them, because the
// scanner reads the seat's live state every time rather than trusting the token.
//
// The QR encodes a full URL, /events/<slug>/ticket/<token>. A guest who scans their own pass with a
// phone camera lands on their ticket; the host's scanner reads the token out of the same URL.
//
// Pure except for the HMAC key, so the sign/verify pair and the door rules are unit-tested.

import { createHmac, timingSafeEqual } from 'crypto'
import { signingSecret } from '@/lib/signing-secret'

/** Which table the seat lives in. Same names as lib/events/attendance.ts SeatRef. */
export type PassSeatKind = 'rsvp' | 'ticket'

const KIND_LETTER: Record<PassSeatKind, string> = { rsvp: 'r', ticket: 't' }
const LETTER_KIND: Record<string, PassSeatKind> = { r: 'rsvp', t: 'ticket' }

// TICKET_PASS_SECRET when set; else the unsubscribe key, which every deploy already carries. The
// message is domain-separated ("ticket-pass:v1"), so sharing the key never lets one token stand in
// for the other.
const getSecret = (): string => signingSecret('ticket-pass', ['TICKET_PASS_SECRET', 'UNSUBSCRIBE_SECRET'])

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const TOKEN = /^([rt])([0-9a-f]{32})\.([A-Za-z0-9_-]{22})$/

function mac(kind: PassSeatKind, id: string): string {
  return createHmac('sha256', getSecret())
    .update(`ticket-pass:v1:${kind}:${id.toLowerCase()}`)
    .digest()
    .subarray(0, 16)
    .toString('base64url')
}

/** The pass token for one seat, or null for an id that is not a uuid. */
export function signTicketPass(kind: PassSeatKind, id: string): string | null {
  if (!UUID.test(id) || !KIND_LETTER[kind]) return null
  return `${KIND_LETTER[kind]}${id.replace(/-/g, '').toLowerCase()}.${mac(kind, id)}`
}

/** The seat a token names, when its HMAC holds. Anything else is null. */
export function verifyTicketPass(token: unknown): { kind: PassSeatKind; id: string } | null {
  if (typeof token !== 'string') return null
  const m = TOKEN.exec(token.trim())
  if (!m) return null
  const kind = LETTER_KIND[m[1]]
  const hex = m[2]
  const id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
  const want = Buffer.from(mac(kind, id))
  const got = Buffer.from(m[3])
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null
  return { kind, id }
}

/** The ticket page path for a seat. */
export function ticketPassPath(slug: string, token: string): string {
  return `/events/${encodeURIComponent(slug)}/ticket/${token}`
}

/**
 * Pull the token out of whatever the scanner read: the full ticket URL (any host, since a preview
 * deploy scans production passes), a bare path, or the bare token typed in by hand.
 */
export function tokenFromScan(raw: string): string | null {
  const text = (raw ?? '').trim()
  if (!text) return null
  if (TOKEN.test(text)) return text
  const m = /\/ticket\/([rt][0-9a-f]{32}\.[A-Za-z0-9_-]{22})(?:[/?#]|$)/.exec(text)
  return m ? m[1] : null
}

// ── WHAT THE DOOR SAYS ───────────────────────────────────────────────────────────────────────────

/** The seat as the door reads it. Built from either table by the store. */
export interface DoorSeat {
  kind: PassSeatKind
  /** going / maybe / waitlist / not_going for an RSVP; pending / succeeded / failed / refunded for a ticket. */
  status: string
  approvalStatus: string | null
  refunded: boolean
  attendedAt: string | null
  /** True when an online payment or a ticket stands behind this seat (a ticket row, or an RSVP minted from one). */
  paidOnline: boolean
  /** How many people the seat lets in (1 + plus-ones, or the ticket quantity). */
  admits: number
}

export type DoorVerdict =
  | { kind: 'admit' }
  | { kind: 'already_in'; at: string }
  | { kind: 'owes'; cents: number }
  | { kind: 'pending' }
  | { kind: 'waitlist' }
  | { kind: 'not_valid' }

/**
 * The door's one rule, in order: a seat that is not live is refused; a seat already marked says when;
 * an unpaid seat on a priced event shows the door price; everything else walks in. `doorPriceCents`
 * is the price of one admission at the door (0 for a free event).
 */
export function doorVerdict(seat: DoorSeat, doorPriceCents: number): DoorVerdict {
  if (seat.kind === 'ticket') {
    if (seat.refunded || seat.status !== 'succeeded') return { kind: 'not_valid' }
  } else {
    if (seat.approvalStatus === 'pending') return { kind: 'pending' }
    if (seat.status === 'waitlist') return { kind: 'waitlist' }
    if (seat.status !== 'going') return { kind: 'not_valid' }
  }
  if (seat.attendedAt) return { kind: 'already_in', at: seat.attendedAt }
  if (!seat.paidOnline && doorPriceCents > 0) return { kind: 'owes', cents: doorPriceCents * Math.max(1, seat.admits) }
  return { kind: 'admit' }
}

/** One tier, as much of it as the door price needs. */
export interface DoorPriceTier {
  pricingMode: string
  priceCents: number | null
  memberOnly: boolean
  spaceMembersOnly: boolean
  active: boolean
}

/**
 * What one admission costs at the door. Mirrors the "Pay the $X at the door" line the public join
 * door prints (lib/events/public-join-door.ts): the first open, fixed-price general tier, else the
 * event's flat price. A buyer-chosen tier (pay what you can, sliding, donation) has no fixed door
 * price, so the door shows none rather than inventing one.
 */
export function doorPriceCents(flatPriceCents: number | null, tiers: readonly DoorPriceTier[]): number {
  const general = tiers.find((t) => t.active && !t.memberOnly && !t.spaceMembersOnly)
  if (general) return general.pricingMode === 'fixed' ? Math.max(0, general.priceCents ?? 0) : 0
  return Math.max(0, flatPriceCents ?? 0)
}
