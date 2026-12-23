import 'server-only'
import { boundRpc } from '@/lib/supabase/bound-rpc'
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
  /** The tier a door card payment buys (the general one), or null for a flat-price event. */
  generalTierId: string | null
}

interface LoadedPass {
  token: string
  seatId: string
  /** Who a door payment is charged to: the member, else the guest's address. */
  holder: { profileId: string | null; guestEmail: string | null }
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
  disputed_at?: string | null
  qty: number | null
  attended_at: string | null
}

const RSVP_COLS = 'id, event_id, profile_id, status, approval_status, plus_ones, guest_name, guest_email, attended_at, from_ticket_id'
const TICKET_COLS = 'id, event_id, buyer_profile_id, guest_email, status, refunded_at, disputed_at, qty, attended_at'

async function loadPassEvent(eventId: string): Promise<PassEvent | null> {
  const db = createAdminClient()
  const [{ data: ev }, { data: tiers }] = await Promise.all([
    db.from('events').select('id, slug, title, starts_at, ends_at, time_zone, is_cancelled, price_cents').eq('id', eventId).maybeSingle(),
    db
      .from('event_ticket_types')
      .select('id, pricing_mode, price_cents, member_only, space_members_only, active, sort_order')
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
  const rawTiers = (tiers ?? []) as unknown as {
    id: string
    pricing_mode: string
    price_cents: number | null
    member_only: boolean | null
    space_members_only: boolean | null
    active: boolean | null
  }[]
  const tierRows = rawTiers.map<DoorPriceTier>((t) => ({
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
    generalTierId: rawTiers.find((t) => t.active !== false && !t.member_only && !t.space_members_only)?.id ?? null,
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
    // Paid at the door by card (LIVE-4171), or bought a ticket after making the RSVP themselves: the
    // ticket does not take over an RSVP the person made (from_ticket_id stays null, migration
    // 20270345005100). It is still one person, so this pass answers as that ticket: showing one pass
    // and then the other must not admit two people.
    const ownTicket = await firstLiveTicketId(r.event_id, r.profile_id, r.guest_email)
    const ownToken = ownTicket ? signTicketPass('ticket', ownTicket) : null
    const viaOwn = ownTicket && ownToken ? await loadSeatPass('ticket', ownTicket, ownToken) : null
    if (viaOwn) return viaOwn
    const event = await loadPassEvent(r.event_id)
    if (!event) return null
    return {
      token,
      seatId: r.id,
      holder: { profileId: r.profile_id, guestEmail: r.guest_email },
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
    holder: { profileId: t.buyer_profile_id, guestEmail: t.guest_email },
    event,
    holderName: await holderName(t.buyer_profile_id, nameFromEmail(t.guest_email)),
    seat: {
      kind,
      status: t.status,
      approvalStatus: null,
      // A chargeback holds the money, so the pass is refused the way a refunded one is.
      refunded: !!(t.refunded_at || t.disputed_at),
      attendedAt: t.attended_at ?? (await rsvpMarkFor(t)),
      paidOnline: true,
      admits: Math.max(1, Number(t.qty) || 1),
    },
  }
}

/** The ticket that stands for this person (a member, or a guest by address): their oldest live one, which is
 *  also the one their own ticket page shows. Any other ticket they bought is for someone else. The same rule
 *  as private.door_ticket_for_rsvp (migration 20270402030000). */
async function firstLiveTicketId(eventId: string, profileId: string | null, guestEmail: string | null): Promise<string | null> {
  if (!profileId && !guestEmail) return null
  let q = createAdminClient()
    .from('event_tickets')
    .select('id')
    .eq('event_id', eventId)
    .eq('status', 'succeeded')
    .is('refunded_at', null)
  q = profileId ? q.eq('buyer_profile_id', profileId) : q.is('buyer_profile_id', null).eq('guest_email', (guestEmail ?? '').toLowerCase())
  const { data } = await q.order('created_at', { ascending: true }).order('id', { ascending: true }).limit(1)
  return ((data ?? []) as { id: string }[])[0]?.id ?? null
}

/** When the host already marked this ticket's person present on their RSVP row, from the guest list. */
async function rsvpMarkFor(t: TicketRow): Promise<string | null> {
  if (!t.buyer_profile_id && !t.guest_email) return null
  const q = createAdminClient().from('event_rsvps').select('attended_at, from_ticket_id').eq('event_id', t.event_id)
  const { data } = await (t.buyer_profile_id
    ? q.eq('profile_id', t.buyer_profile_id)
    : q.is('profile_id', null).eq('guest_email', (t.guest_email ?? '').toLowerCase())
  ).maybeSingle()
  const r = data as { attended_at: string | null; from_ticket_id: string | null } | null
  if (!r?.attended_at) return null
  const standsFor = r.from_ticket_id ?? (await firstLiveTicketId(t.event_id, t.buyer_profile_id, t.guest_email))
  return standsFor === t.id ? r.attended_at : null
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
    db
      .from('event_rsvps')
      .select('attended_at, from_ticket_id, approval_status, profile_id, guest_email')
      .eq('event_id', eventId)
      .eq('status', 'going'),
    db.from('event_tickets').select('attended_at, refunded_at, buyer_profile_id, guest_email').eq('event_id', eventId).eq('status', 'succeeded'),
  ])
  const t = ((tickets ?? []) as { attended_at: string | null; refunded_at: string | null; buyer_profile_id: string | null; guest_email: string | null }[]).filter(
    (x) => !x.refunded_at,
  )
  // One person, one count. An RSVP minted from a ticket, or held by someone who also holds a ticket (a
  // door card payment, or a ticket bought after RSVPing), is that ticket's person: it counts as in when
  // either of the two was scanned.
  const key = (p: string | null, e: string | null) => (p ? `p:${p}` : e ? `e:${e.toLowerCase()}` : null)
  const ticketIn = new Map<string, boolean>()
  for (const x of t) {
    const k = key(x.buyer_profile_id, x.guest_email)
    if (k) ticketIn.set(k, (ticketIn.get(k) ?? false) || !!x.attended_at)
  }
  const rsvpRows = ((rsvps ?? []) as {
    attended_at: string | null
    from_ticket_id: string | null
    approval_status: string | null
    profile_id: string | null
    guest_email: string | null
  }[]).filter((x) => x.approval_status !== 'pending')
  let inCount = t.filter((x) => x.attended_at).length
  let total = t.length
  for (const x of rsvpRows) {
    const k = key(x.profile_id, x.guest_email)
    if (x.from_ticket_id || (k && ticketIn.has(k))) {
      // The ticket already counts this person; an RSVP-side scan still counts them as in.
      if (x.attended_at && k && ticketIn.get(k) === false) {
        inCount += 1
        ticketIn.set(k, true)
      }
      continue
    }
    total += 1
    if (x.attended_at) inCount += 1
  }
  return { in: inCount, total }
}

// The door functions are newer than the generated types (migration 20270402030000).
type DoorRpc = (name: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { code?: string; message: string } | null }>
const doorRpc: DoorRpc = (name, args) => {
  const db = createAdminClient()
  return boundRpc<DoorRpc>(db)(name, args)
}

/**
 * The door's one write: the host's attendance mark on the seat, and nothing else. door_admit_seat decides
 * and writes in one transaction, so two stations, two passes for one person, and an event cancelled a moment
 * ago all land on one answer. authz-delegated: the scanner action gates the caller as a manager of `eventId`
 * first, and the write is bound to that event, so a seat from another event cannot be marked here.
 */
export async function markSeatAtDoor(eventId: string, kind: PassSeatKind, seatId: string, byProfileId: string): Promise<boolean> {
  const { data, error } = await doorRpc('door_admit_seat', { _event: eventId, _kind: kind, _seat: seatId, _by: byProfileId })
  if (!error) return (data as { outcome?: string } | null)?.outcome === 'admitted'
  // Only where the migration has not run yet: the guarded update still lets one station win a seat.
  if (error.code !== 'PGRST202') {
    console.error('[door] admit failed', { eventId, message: error.message })
    return false
  }
  const res = await setSeatAttended(createAdminClient(), { eventId, seat: { kind, id: seatId }, attended: true, byProfileId, firstScanOnly: true })
  return res.ok
}

interface DoorDecision {
  outcome: 'admitted' | 'duplicate' | 'review'
  reason: string | null
  at: string | null
}

/** Record one offline scan and decide it, once per scan id. Null when it could not be recorded, so the phone
 *  keeps it. `hold` is set when the caller no longer runs this door: the scan is kept and admits nobody. */
export async function recordOfflineScan(input: {
  scanId: string
  eventId: string
  kind: PassSeatKind
  seatId: string
  scannedAt: string
  byProfileId: string
  hold: 'shift_revoked' | 'shift_expired' | null
  owes: boolean
}): Promise<DoorDecision | null> {
  const { data, error } = await doorRpc('door_sync_scan', {
    _scan: input.scanId, _event: input.eventId, _kind: input.kind, _seat: input.seatId,
    _scanned_at: input.scannedAt, _by: input.byProfileId, _hold: input.hold, _owes: input.owes,
  })
  if (error) console.error('[door] offline scan not recorded', { eventId: input.eventId, message: error.message })
  const r = data as { outcome?: string; reason?: string | null; at?: string | null } | null
  if (error || (r?.outcome !== 'admitted' && r?.outcome !== 'duplicate' && r?.outcome !== 'review')) return null
  return { outcome: r.outcome, reason: r.reason ?? null, at: r.at ?? null }
}

export interface DoorReview {
  id: string
  holderName: string
  scannedBy: string
  scannedAt: string
  reason: string
}

/** The offline scans a manager still has to settle. Null when they could not be read, which is not "none". */
export async function listDoorReviews(eventId: string): Promise<DoorReview[] | null> {
  const { data, error } = await doorRpc('door_open_reviews', { _event: eventId })
  if (error) {
    if (error.code === 'PGRST202') return []
    console.error('[door] reviews not read', { eventId, message: error.message })
    return null
  }
  const rows = (data ?? []) as { id: string; seatKind: PassSeatKind; seatId: string; scannedAt: string; reason: string | null; scannedBy: string }[]
  return Promise.all(rows.map(async (r) => {
    const token = signTicketPass(r.seatKind, r.seatId)
    const pass = token ? await loadTicketPass(token) : null
    return { id: r.id, holderName: pass?.holderName ?? 'Guest', scannedBy: r.scannedBy, scannedAt: r.scannedAt, reason: r.reason ?? 'not_valid' }
  }))
}

/** Settle one held scan, once. Returns the outcome word, or null when the write did not land. */
export async function resolveDoorReview(eventId: string, scanId: string, byProfileId: string, admit: boolean): Promise<string | null> {
  const { data, error } = await doorRpc('door_resolve_scan', { _scan: scanId, _event: eventId, _by: byProfileId, _admit: admit })
  if (error) console.error('[door] review not settled', { eventId, message: error.message })
  return error ? null : ((data as { outcome?: string } | null)?.outcome ?? null)
}
