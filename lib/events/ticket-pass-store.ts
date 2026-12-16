import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { setSeatAttended } from './attendance'
import { doorPriceCents, signTicketPass, verifyTicketPass, type DoorPriceTier, type DoorSeat, type PassSeatKind } from './ticket-pass'

// THE TICKET PASS READS (LIVE-4170). The pure rules live in ./ticket-pass.ts; this file reads the rows
// they run over. Service role, because a guest seat has no session behind it and a member's ticket
// page is reached by its token (a read capability, see the header of ./ticket-pass.ts). Every read is
// one seat or one event, and returns only what the holder's own ticket shows: the event's title and
// time, the holder's name, how many it admits, and its state. No venue, no host, no other attendee.
//
// authz-delegated: the ticket page is gated by the token's HMAC (verifyTicketPass) before any read,
// and the door scanner's action gates the caller as host, cohost or staff before it calls in here.

interface PassEvent {
  id: string
  slug: string
  title: string
  startsAt: string
  endsAt: string | null
  timeZone: string | null
  isCancelled: boolean
  /** One admission's price at the door, 0 for a free event. */
  doorPriceCents: number
}

interface LoadedPass {
  token: string
  seatId: string
  event: PassEvent
  seat: DoorSeat
  holderName: string
}

type RsvpRow = {
  id: string
  event_id: string
  profile_id: string | null
  status: string
  approval_status: string | null
  plus_ones: number | null
  guest_name: string | null
  guest_email: string | null
  attended_at: string | null
  from_ticket_id: string | null
}

type TicketRow = {
  id: string
  event_id: string
  buyer_profile_id: string | null
  guest_email: string | null
  status: string
  refunded_at: string | null
  qty: number | null
  attended_at: string | null
}

const RSVP_COLS = 'id, event_id, profile_id, status, approval_status, plus_ones, guest_name, guest_email, attended_at, from_ticket_id'
const TICKET_COLS = 'id, event_id, buyer_profile_id, guest_email, status, refunded_at, qty, attended_at'

async function loadPassEvent(eventId: string): Promise<PassEvent | null> {
  const db = createAdminClient()
  const [{ data: ev }, { data: tiers }] = await Promise.all([
    db.from('events').select('id, slug, title, starts_at, ends_at, time_zone, is_cancelled, price_cents').eq('id', eventId).maybeSingle(),
    db
      .from('event_ticket_types')
      .select('pricing_mode, price_cents, member_only, space_members_only, active, sort_order')
      .eq('event_id', eventId)
      .order('sort_order', { ascending: true }),
  ])
  const e = ev as {
    id: string
    slug: string
    title: string
    starts_at: string
    ends_at: string | null
    time_zone: string | null
    is_cancelled: boolean | null
    price_cents: number | null
  } | null
  if (!e) return null
  const tierRows = ((tiers ?? []) as unknown as {
    pricing_mode: string
    price_cents: number | null
    member_only: boolean | null
    space_members_only: boolean | null
    active: boolean | null
  }[]).map<DoorPriceTier>((t) => ({
    pricingMode: t.pricing_mode,
    priceCents: t.price_cents,
    memberOnly: !!t.member_only,
    spaceMembersOnly: !!t.space_members_only,
    active: t.active !== false,
  }))
  return {
    id: e.id,
    slug: e.slug,
    title: e.title,
    startsAt: e.starts_at,
    endsAt: e.ends_at,
    timeZone: e.time_zone,
    isCancelled: !!e.is_cancelled,
    doorPriceCents: doorPriceCents(e.price_cents, tierRows),
  }
}

async function holderName(profileId: string | null, fallback: string | null): Promise<string> {
  if (profileId) {
    const { data } = await createAdminClient().from('profiles').select('display_name, handle').eq('id', profileId).maybeSingle()
    const p = data as { display_name: string | null; handle: string | null } | null
    if (p?.display_name) return p.display_name
    if (p?.handle) return `@${p.handle}`
  }
  return fallback?.trim() || 'Guest'
}

/** Email addresses never print on a pass: "dana@x.com" reads as "dana". */
function nameFromEmail(email: string | null): string | null {
  const local = email?.split('@')[0]?.trim()
  return local ? local : null
}

/** The seat a verified token names, with its event. Null for a bad token or a missing row. */
export async function loadTicketPass(token: string): Promise<LoadedPass | null> {
  const ref = verifyTicketPass(token)
  if (!ref) return null
  return loadSeatPass(ref.kind, ref.id, token)
}

async function loadSeatPass(kind: PassSeatKind, id: string, token: string): Promise<LoadedPass | null> {
  const db = createAdminClient()
  if (kind === 'rsvp') {
    const { data } = await db.from('event_rsvps').select(RSVP_COLS).eq('id', id).maybeSingle()
    const r = data as RsvpRow | null
    if (!r) return null
    // An RSVP minted from a ticket is that ticket's seat: the door marks the ticket, so the counter and
    // the roster see one person once, whichever of the two passes was shown.
    if (r.from_ticket_id) {
      const ticketToken = signTicketPass('ticket', r.from_ticket_id)
      if (ticketToken) {
        const viaTicket = await loadSeatPass('ticket', r.from_ticket_id, ticketToken)
        if (viaTicket) return viaTicket
      }
    }
    const event = await loadPassEvent(r.event_id)
    if (!event) return null
    return {
      token,
      seatId: r.id,
      event,
      holderName: await holderName(r.profile_id, r.guest_name ?? nameFromEmail(r.guest_email)),
      seat: {
        kind,
        status: r.status,
        approvalStatus: r.approval_status,
        refunded: false,
        attendedAt: r.attended_at,
        paidOnline: !!r.from_ticket_id,
        admits: 1 + Math.max(0, Number(r.plus_ones) || 0),
      },
    }
  }
  const { data } = await db.from('event_tickets').select(TICKET_COLS).eq('id', id).maybeSingle()
  const t = data as TicketRow | null
  if (!t) return null
  const event = await loadPassEvent(t.event_id)
  if (!event) return null
  return {
    token,
    seatId: t.id,
    event,
    holderName: await holderName(t.buyer_profile_id, nameFromEmail(t.guest_email)),
    seat: {
      kind,
      status: t.status,
      approvalStatus: null,
      refunded: !!t.refunded_at,
      attendedAt: t.attended_at,
      paidOnline: true,
      admits: Math.max(1, Number(t.qty) || 1),
    },
  }
}

/**
 * The signed-in member's own pass for one event: a live ticket they hold first (it is what they paid
 * for), else their RSVP. Null when they hold neither.
 */
export async function myTicketPassToken(eventId: string, profileId: string): Promise<string | null> {
  const db = createAdminClient()
  const [{ data: tickets }, { data: rsvp }] = await Promise.all([
    db
      .from('event_tickets')
      .select('id')
      .eq('event_id', eventId)
      .eq('buyer_profile_id', profileId)
      .eq('status', 'succeeded')
      .is('refunded_at', null)
      .order('created_at', { ascending: true })
      .limit(1),
    db.from('event_rsvps').select('id, status').eq('event_id', eventId).eq('profile_id', profileId).maybeSingle(),
  ])
  const ticketId = ((tickets ?? []) as { id: string }[])[0]?.id
  if (ticketId) return signTicketPass('ticket', ticketId)
  const r = rsvp as { id: string; status: string } | null
  if (r && r.status !== 'not_going') return signTicketPass('rsvp', r.id)
  return null
}

/** How many seats on this event are in, out of how many live ones. For the scanner's counter. */
export async function doorCounts(eventId: string): Promise<{ in: number; total: number }> {
  const db = createAdminClient()
  const [{ data: rsvps }, { data: tickets }] = await Promise.all([
    db.from('event_rsvps').select('attended_at, from_ticket_id, approval_status').eq('event_id', eventId).eq('status', 'going'),
    db.from('event_tickets').select('attended_at, refunded_at').eq('event_id', eventId).eq('status', 'succeeded'),
  ])
  // An RSVP minted from a ticket is the same person as that ticket; count the ticket once.
  const r = ((rsvps ?? []) as { attended_at: string | null; from_ticket_id: string | null; approval_status: string | null }[]).filter(
    (x) => !x.from_ticket_id && x.approval_status !== 'pending',
  )
  const t = ((tickets ?? []) as { attended_at: string | null; refunded_at: string | null }[]).filter((x) => !x.refunded_at)
  return {
    in: r.filter((x) => x.attended_at).length + t.filter((x) => x.attended_at).length,
    total: r.length + t.length,
  }
}

/**
 * The door's one write: the host's attendance mark on the seat (lib/events/attendance.ts), two columns
 * and nothing else. authz-delegated: the scanner action gates the caller as a manager of `eventId` first,
 * and the write is bound to that event, so a seat from another event cannot be marked here.
 */
export async function markSeatAtDoor(eventId: string, kind: PassSeatKind, seatId: string, byProfileId: string): Promise<boolean> {
  const res = await setSeatAttended(createAdminClient(), { eventId, seat: { kind, id: seatId }, attended: true, byProfileId })
  return res.ok
}
