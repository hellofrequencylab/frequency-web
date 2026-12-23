import type { SupabaseClient } from '@supabase/supabase-js'
import { createAdminClient } from '@/lib/supabase/admin'
import { getCapacityInfo, type CapacityInfo } from '@/lib/events/capacity'
import { listPendingApprovals } from '@/lib/events/rsvp-depth'
import { listQuestions, listEventAnswers, type EventQuestion } from '@/lib/events/questions'
import type { SeatRef } from '@/lib/events/attendance'

// Read layer for the host Manage Dashboard (EVENTS-REWORK A2). Pure reads on the
// admin client; the page already authorized the caller as host/cohost before
// calling any of these. Each loader is independent so the page can put them
// behind their own <Suspense> (PAGE-FRAMEWORK §5) and they fetch in parallel.

export interface ManageGuest {
  /** THE SEAT (PROG-GD4): the row this person holds, an event_rsvps row or a succeeded
   *  event_tickets row. The only identifier EVERY seat has — a guest seat has no profile, so this
   *  is what a list key and any per-seat host action must be built on. A ticket seat is listed
   *  here because a ticket holder on a tickets-mode event has no RSVP row (LIVE-317) and the
   *  host still has to be able to count them at the door. */
  seat: SeatRef
  /** Null for a signed-out guest seat (20270303000000). */
  profileId: string | null
  /** For a guest: the address they RSVP'd with. The host's only way to reach them. */
  guestEmail: string | null
  displayName: string
  /** Empty string for a guest — there is no profile to link to, and GuestName renders plain text. */
  handle: string
  avatarUrl: string | null
  status: 'going' | 'maybe' | 'waitlist' | 'not_going'
  plusOnes: number
  plusOneNames: string[]
  approvalStatus: 'none' | 'pending' | 'approved'
  /** Has this guest logged a verified check-in for the event? Self-logged, members only. */
  checkedIn: boolean
  /** When the host marked this seat present (PROG-GD4), or null. Host-attested, every seat kind. */
  attendedAt: string | null
  createdAt: string
  /** What this person paid for, when they hold a ticket (LIVE-2548): the tier, how many seats the
   *  purchase covers, and the amount. Null for an RSVP with no ticket. A member who holds BOTH an
   *  RSVP and a ticket is listed once, on the RSVP row, and their ticket rides here. */
  ticket?: GuestTicket | null
}

export interface GuestTicket {
  ticketId: string
  /** The tier's name, or null for a flat-price ticket or a tier that is gone. */
  tierName: string | null
  qty: number
  amountCents: number
  currency: string
  /** A host gave this ticket (LIVE-2571): no money in it, so it is taken back, never refunded. */
  comped?: boolean
}

interface RsvpRow {
  id: string
  guest_email: string | null
  guest_name: string | null
  profile_id: string | null
  status: ManageGuest['status']
  plus_ones: number | null
  plus_one_names: string[] | null
  approval_status: ManageGuest['approvalStatus'] | null
  attended_at: string | null
  created_at: string
  profile: { id: string; display_name: string; handle: string; avatar_url: string | null } | null
}

interface TicketRow {
  id: string
  buyer_profile_id: string | null
  ticket_type_id: string | null
  qty: number | null
  amount_cents: number | null
  currency: string | null
  guest_email: string | null
  attended_at: string | null
  comped_at: string | null
  created_at: string
  buyer: { id: string; display_name: string; handle: string; avatar_url: string | null } | null
}

/** The full RSVP roster with the depth columns the dashboard reads (plus_one_names,
 *  approval_status are newer than the generated types → untyped client). */
export async function loadRoster(eventId: string): Promise<ManageGuest[]> {
  const admin = createAdminClient()
  const [rsvpRes, ticketRes, checkedIn] = await Promise.all([
    // event_rsvps is typed, but plus_one_names / approval_status are newer than the
    // generated types; the select string is loosely typed and the row payload is
    // cast below (ADR-246: cast the payload, not the client).
    admin
      .from('event_rsvps')
      .select(
        'id, profile_id, guest_email, guest_name, status, plus_ones, plus_one_names, approval_status, attended_at, created_at, profile:profiles!profile_id ( id, display_name, handle, avatar_url )',
      )
      .eq('event_id', eventId)
      .order('created_at', { ascending: true }),
    // TICKET SEATS (PROG-GD4). A succeeded, unrefunded ticket is a seat (LIVE-317) and its holder
    // has no RSVP row on a tickets-mode event, so without this read the host's roster could not
    // show, or count, anyone who paid. Same predicate the Sales module lists.
    admin
      .from('event_tickets')
      .select(
        'id, buyer_profile_id, ticket_type_id, qty, amount_cents, currency, guest_email, attended_at, comped_at, created_at, buyer:profiles!buyer_profile_id ( id, display_name, handle, avatar_url )',
      )
      .eq('event_id', eventId)
      .eq('status', 'succeeded')
      .is('refunded_at', null)
      .order('created_at', { ascending: true }),
    loadCheckedInIds(eventId),
  ])
  const ticketRows = (ticketRes.data ?? []) as unknown as TicketRow[]
  const tierNames = await loadTierNames(ticketRows.map((t) => t.ticket_type_id))
  const ticketOf = (t: TicketRow): GuestTicket => ({
    ticketId: t.id,
    tierName: t.ticket_type_id ? (tierNames.get(t.ticket_type_id) ?? null) : null,
    qty: Math.max(1, Number(t.qty) || 1),
    amountCents: Number(t.amount_cents) || 0,
    currency: t.currency ?? 'usd',
    comped: t.comped_at != null,
  })
  // A member's tickets, keyed by profile, so an RSVP row can carry the ticket its holder bought.
  const ticketByProfile = new Map<string, GuestTicket>()
  for (const t of ticketRows) {
    const pid = t.buyer?.id
    if (pid && !ticketByProfile.has(pid)) ticketByProfile.set(pid, ticketOf(t))
  }

  // 🔴 This used to end in `.filter((r) => r.profile != null)`, which was harmless when profile_id
  // was NOT NULL and became a silent bug the moment guest seats existed: guests occupy real
  // capacity (the trigger is identity-blind) but vanished from the host's roster, so the dashboard
  // showed fewer people than the room actually held and the host had no way to see, or contact,
  // anyone who RSVP'd without an account. Every seat is listed now; the profile is what is optional.
  const rsvpSeats: ManageGuest[] = ((rsvpRes.data ?? []) as unknown as RsvpRow[]).map((r) => ({
    seat: { kind: 'rsvp', id: r.id },
    profileId: r.profile?.id ?? null,
    guestEmail: r.guest_email ?? null,
    // Best name available, in descending order of what the host can actually act on. The address
    // is a real fallback rather than a placeholder: it is how they reach an anonymous guest.
    displayName: r.profile?.display_name ?? r.guest_name ?? r.guest_email ?? 'Guest',
    handle: r.profile?.handle ?? '',
    avatarUrl: r.profile?.avatar_url ?? null,
    status: r.status,
    plusOnes: Math.max(0, r.plus_ones ?? 0),
    plusOneNames: Array.isArray(r.plus_one_names) ? r.plus_one_names : [],
    approvalStatus: r.approval_status ?? 'none',
    // The check-in ledger keys on (event, profile), so a guest can never appear in it. False here is
    // "we cannot know", not "did not attend". That gap closes one guest at a time rather than in
    // aggregate (ADR-1033): a guest who signs in with the address they RSVP'd with has their seat
    // claimed on the way through (claim_guest_rsvps runs at /auth/callback), which turns them into a
    // profile that CAN be checked in and counted here. A guest who never signs in stays unknowable,
    // because both this count and WAM are defined on profile ids.
    checkedIn: r.profile ? checkedIn.has(r.profile.id) : false,
    attendedAt: r.attended_at ?? null,
    createdAt: r.created_at,
    ticket: r.profile ? (ticketByProfile.get(r.profile.id) ?? null) : null,
  }))

  // One row per person: a member who holds BOTH an RSVP row and a ticket (a claimed guest ticket
  // beside a claimed guest RSVP, or a priced RSVP-mode event) is listed once, on the RSVP row,
  // which is the row every other host action already keys on. A ticket whose buyer is on no RSVP
  // row, and every guest ticket (no buyer at all), is its own seat.
  const rsvpProfiles = new Set(rsvpSeats.map((g) => g.profileId).filter((id): id is string => !!id))
  const ticketSeats: ManageGuest[] = ticketRows
    .filter((t) => !(t.buyer?.id && rsvpProfiles.has(t.buyer.id)))
    .map((t) => ({
      seat: { kind: 'ticket', id: t.id },
      profileId: t.buyer?.id ?? null,
      guestEmail: t.guest_email ?? null,
      // Tickets carry no guest name column (LIVE-319): the address is the identity, and the only
      // way the host can reach a guest ticket holder.
      displayName: t.buyer?.display_name ?? t.guest_email ?? 'Ticket holder',
      handle: t.buyer?.handle ?? '',
      avatarUrl: t.buyer?.avatar_url ?? null,
      status: 'going',
      plusOnes: 0,
      plusOneNames: [],
      approvalStatus: 'none',
      checkedIn: t.buyer ? checkedIn.has(t.buyer.id) : false,
      attendedAt: t.attended_at ?? null,
      createdAt: t.created_at,
      ticket: ticketOf(t),
    }))

  return [...rsvpSeats, ...ticketSeats]
}

/** Tier names by id, for the tickets on a roster. A missing name costs a label, never the roster. */
async function loadTierNames(ids: Array<string | null>): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))]
  const out = new Map<string, string>()
  if (!unique.length) return out
  const { data } = await createAdminClient().from('event_ticket_types').select('id, name').in('id', unique)
  for (const t of (data ?? []) as { id: string; name: string | null }[]) if (t.name) out.set(t.id, t.name)
  return out
}

/** Profile ids that have logged a verified check-in for this event. Check-in is
 *  recorded once per (event, profile) in the append-only engagement ledger with a
 *  deterministic idempotency_key (events/actions.checkInEvent), so a prefix match
 *  on that key is the canonical "who showed up" read. */
async function loadCheckedInIds(eventId: string): Promise<Set<string>> {
  const admin = createAdminClient()
  const { data } = await admin
    .from('engagement_events')
    .select('actor_profile_id')
    .eq('event_type', 'practice.verified')
    .like('idempotency_key', `event_checkin:${eventId}:%`)
  const ids = new Set<string>()
  for (const row of (data ?? []) as { actor_profile_id: string | null }[]) {
    if (row.actor_profile_id) ids.add(row.actor_profile_id)
  }
  return ids
}

export interface RosterAnalytics {
  capacity: CapacityInfo
  going: number
  maybe: number
  waitlist: number
  /** confirmed attendees + the headcount they're each bringing */
  headcount: number
  /** verified check-ins logged so far (self-logged, members only) */
  checkedIn: number
  /** seats the host marked present (PROG-GD4), every seat kind */
  attended: number
  /** % of capacity filled by confirmed 'going' rows (null = unlimited) */
  utilization: number | null
}

/** Headline analytics for the StatCard row. Derived from the roster (no extra
 *  query) plus the canonical capacity read (the same one the Invite uses). */
export async function loadAnalytics(
  eventId: string,
  roster: ManageGuest[],
): Promise<RosterAnalytics> {
  const capacity = await getCapacityInfo(eventId)
  const goingGuests = roster.filter((g) => g.status === 'going' && g.approvalStatus !== 'pending')
  const going = goingGuests.length
  const maybe = roster.filter((g) => g.status === 'maybe').length
  const waitlist = roster.filter((g) => g.status === 'waitlist').length
  const checkedIn = roster.filter((g) => g.checkedIn).length
  const attended = roster.filter((g) => g.attendedAt != null).length
  const headcount = going + goingGuests.reduce((sum, g) => sum + g.plusOnes, 0)
  // Utilize the fresh roster count (computed above), not capacity.going from the
  // separate capacity read, so the % matches the going number shown beside it.
  const utilization =
    capacity.capacity != null && capacity.capacity > 0
      ? Math.round((going / capacity.capacity) * 100)
      : null
  return { capacity, going, maybe, waitlist, headcount, checkedIn, attended, utilization }
}

export interface PendingGuest {
  /** The RSVP row. The handle a host approves by, and the only one a guest seat has. */
  rsvpId: string
  /** Null for a signed-out guest request. */
  profileId: string | null
  displayName: string
  handle: string
  avatarUrl: string | null
  status: 'going' | 'maybe' | 'waitlist' | 'not_going'
  createdAt: string
}

/** The approval queue, joined to profiles for display.
 *
 *  Guest requests are included. They previously could not be: the queue mapped `p.profileId`
 *  straight into `profileMap()`, so a guest's NULL became `.in('id', [null])` and the request
 *  vanished — the person waited on an approval the host was never shown. */
export async function loadPendingApprovals(eventId: string): Promise<PendingGuest[]> {
  const pending = await listPendingApprovals(eventId)
  if (pending.length === 0) return []

  // Only real ids reach the profile lookup; a guest has nothing to look up.
  const ids = pending.map((p) => p.profileId).filter((id): id is string => typeof id === 'string')
  const profiles = ids.length > 0 ? await profileMap(ids) : new Map()
  return pending.map((p) => {
    const prof = p.profileId ? profiles.get(p.profileId) : null
    return {
      rsvpId: p.rsvpId,
      profileId: p.profileId,
      // A guest's own name, then their address, before the anonymous fallback — the host is being
      // asked to admit a person, so give them the most identifying thing on the row.
      displayName: prof?.displayName ?? p.guestName ?? p.guestEmail ?? (p.profileId ? 'A member' : 'A guest'),
      handle: prof?.handle ?? '',
      avatarUrl: prof?.avatarUrl ?? null,
      status: p.status,
      createdAt: p.createdAt,
    }
  })
}

export interface QuestionnaireData {
  questions: EventQuestion[]
  /** answers grouped by respondent, in roster order, each carrying their name */
  responses: {
    /** One row per respondent: the profile id for a member, `seat:<rsvp id>` for a signed-out
     *  guest who answered through their seat link (PROG-GD2). Stable across renders. */
    respondentKey: string
    profileId: string | null
    displayName: string
    handle: string
    answers: Record<string, string>
  }[]
}

/** Questions + the answer roster, shaped for the responses table + CSV export. A guest's answers
 *  (rsvp_id set, profile_id null) sit beside the members', named from the seat the way the roster
 *  names it: the name they gave, else their address, since that is how the host reaches them. */
export async function loadQuestionnaire(eventId: string): Promise<QuestionnaireData> {
  const [questions, answers] = await Promise.all([
    listQuestions(eventId),
    listEventAnswers(eventId),
  ])
  if (questions.length === 0) return { questions, responses: [] }

  const respondentIds = Array.from(new Set(answers.flatMap((a) => (a.profileId ? [a.profileId] : []))))
  const hasGuestAnswers = answers.some((a) => !a.profileId && a.rsvpId)
  const [profiles, roster] = await Promise.all([
    profileMap(respondentIds),
    hasGuestAnswers ? loadRoster(eventId) : Promise.resolve([] as ManageGuest[]),
  ])
  // A guest's answers key on the RSVP row (rsvp_id), so only RSVP seats can name them; a ticket
  // seat (PROG-GD4) has no answers to name.
  const seatNames = new Map(
    roster.flatMap((g) => (g.seat.kind === 'rsvp' ? [[g.seat.id, g.displayName] as const] : [])),
  )

  const byRespondent = new Map<string, { profileId: string | null; answers: Record<string, string> }>()
  for (const a of answers) {
    const key = a.profileId ?? (a.rsvpId ? `seat:${a.rsvpId}` : null)
    if (!key) continue
    const bucket = byRespondent.get(key) ?? { profileId: a.profileId, answers: {} }
    bucket.answers[a.questionId] = a.answer
    byRespondent.set(key, bucket)
  }

  const responses = Array.from(byRespondent.entries()).map(([respondentKey, { profileId, answers: answerMap }]) => {
    if (profileId) {
      const prof = profiles.get(profileId)
      return {
        respondentKey,
        profileId,
        displayName: prof?.displayName ?? 'A member',
        handle: prof?.handle ?? '',
        answers: answerMap,
      }
    }
    return {
      respondentKey,
      profileId: null,
      displayName: seatNames.get(respondentKey.slice('seat:'.length)) ?? 'Guest',
      handle: '',
      answers: answerMap,
    }
  })

  return { questions, responses }
}

export interface SentDispatch {
  id: string
  title: string | null
  body: string
  createdAt: string
  authorName: string | null
  toDispatch: boolean
  toSms: boolean
}

/** The Event Dispatches the host has already posted, newest first. */
export async function loadSentDispatches(eventId: string): Promise<SentDispatch[]> {
  // event_dispatches isn't in lib/database.types.ts yet, so the typed client narrows
  // the table name to `never`. Widen this ONE read to an untyped client — the
  // genuinely-untyped case the ADR-246 rule allows (same convention as the
  // lib/events/* data layer + the event Detail page, which read/write these rows).
  // eslint-disable-next-line no-restricted-syntax -- event_dispatches not in generated types yet (ADR-246 exception)
  const admin = createAdminClient() as unknown as SupabaseClient
  const { data } = await admin
    .from('event_dispatches')
    .select(
      'id, title, body, created_at, to_dispatch, to_sms, author:profiles!author_id ( display_name )',
    )
    .eq('event_id', eventId)
    .order('created_at', { ascending: false })
    .limit(50)

  type Row = {
    id: string
    title: string | null
    body: string
    created_at: string
    to_dispatch: boolean | null
    to_sms: boolean | null
    author: { display_name: string | null } | null
  }
  return ((data ?? []) as unknown as Row[]).map((d) => ({
    id: d.id,
    title: d.title,
    body: d.body,
    createdAt: d.created_at,
    authorName: d.author?.display_name ?? null,
    toDispatch: !!d.to_dispatch,
    toSms: !!d.to_sms,
  }))
}

// ── Section A: page views ─────────────────────────────────────────────────────

export interface PageViewStats {
  /** Lifetime page views for this event's public page. */
  total: number
  /** Page views in the last 7 days. */
  last7: number
}

/** Lifetime + 7-day views of this event's public page. Counted from the durable
 *  engagement ledger (engagement_events, event_type 'nav.page_view'), NOT
 *  interaction_events: the latter carries a first-class `path` column but is
 *  retention-purged, so it can never give a true lifetime figure. The viewed path
 *  lives in the context jsonb (context->>'path'), so this ONE read widens to an
 *  untyped client to filter on the jsonb arrow operator (the genuinely-untyped
 *  case ADR-246 allows). */
export async function loadPageViews(slug: string): Promise<PageViewStats> {
  // eslint-disable-next-line no-restricted-syntax -- jsonb arrow filter (context->>path) isn't expressible on the typed client (ADR-246 exception)
  const admin = createAdminClient() as unknown as SupabaseClient
  const path = `/events/${slug}`
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()

  const [totalRes, weekRes] = await Promise.all([
    admin
      .from('engagement_events')
      .select('id', { count: 'exact', head: true })
      .eq('event_type', 'nav.page_view')
      .eq('context->>path', path),
    admin
      .from('engagement_events')
      .select('id', { count: 'exact', head: true })
      .eq('event_type', 'nav.page_view')
      .eq('context->>path', path)
      .gt('created_at', sevenDaysAgo),
  ])

  return { total: totalRes.count ?? 0, last7: weekRes.count ?? 0 }
}

// ── Section B: RSVP-status breakdown ──────────────────────────────────────────

export interface RsvpBreakdown {
  going: number
  /** status='maybe' — surfaced as "Interested" to match the roster/canon label. */
  interested: number
  waitlist: number
  notGoing: number
  /** approval_status='pending' — a request still waiting on the host. */
  pendingApproval: number
  /** Total RSVP rows (any status). */
  total: number
}

/** RSVP-status counts for the breakdown tiles. One cheap read over event_rsvps. */
export async function loadRsvpBreakdown(eventId: string): Promise<RsvpBreakdown> {
  const admin = createAdminClient()
  const { data } = await admin
    .from('event_rsvps')
    .select('status, approval_status')
    .eq('event_id', eventId)

  const rows = (data ?? []) as unknown as {
    status: string | null
    approval_status: string | null
  }[]

  const breakdown: RsvpBreakdown = {
    going: 0,
    interested: 0,
    waitlist: 0,
    notGoing: 0,
    pendingApproval: 0,
    total: rows.length,
  }
  for (const r of rows) {
    // A request is stored as `going` + pending: it counts once, as a request (LIVE-4707).
    if (r.approval_status === 'pending') {
      breakdown.pendingApproval += 1
      continue
    }
    if (r.status === 'going') breakdown.going += 1
    else if (r.status === 'maybe') breakdown.interested += 1
    else if (r.status === 'waitlist') breakdown.waitlist += 1
    else if (r.status === 'not_going') breakdown.notGoing += 1
  }
  return breakdown
}

// ── Section C: buying-intent follow-up ────────────────────────────────────────

export interface FollowUpCandidate {
  profileId: string
  displayName: string
  handle: string
  avatarUrl: string | null
  /** started_checkout = a pending ticket; rsvp_no_purchase = RSVP'd, never bought. */
  signal: 'started_checkout' | 'rsvp_no_purchase'
}

/** Members who signalled buying intent but didn't complete, so the host can reach
 *  out. Two buckets, deduped (a started checkout is the stronger signal and wins):
 *    1. Abandoned checkout: a `pending` event_tickets row (checkout started, not
 *       succeeded).
 *    2. RSVP'd (going/maybe) with no `succeeded` ticket — only on events that
 *       actually sell paid tickets (a free event has nothing to buy, so it's
 *       skipped). Anyone who already has a succeeded ticket is never listed.
 *  Untyped admin for the whole read (event_tickets/event_ticket_types carry newer
 *  columns than the generated types; ADR-246 exception). */
export async function loadFollowUps(eventId: string): Promise<FollowUpCandidate[]> {
  // eslint-disable-next-line no-restricted-syntax -- ticketing tables carry columns newer than the generated types (ADR-246 exception)
  const admin = createAdminClient() as unknown as SupabaseClient

  // Does this event sell paid tickets? The RSVP'd-but-didn't-buy bucket is
  // meaningless on a free event, so gate it on a chargeable ticket tier (any tier
  // whose pricing mode is not 'free').
  const { count: pricedCount } = await admin
    .from('event_ticket_types')
    .select('id', { count: 'exact', head: true })
    .eq('event_id', eventId)
    .neq('pricing_mode', 'free')
  const priced = (pricedCount ?? 0) > 0

  const [pendingRes, succeededRes] = await Promise.all([
    // Bucket 1 source — intent: checkout started, not succeeded. Newest first.
    admin
      .from('event_tickets')
      .select('buyer_profile_id, created_at')
      .eq('event_id', eventId)
      .eq('status', 'pending')
      .order('created_at', { ascending: false }),
    // Anyone with a succeeded ticket already bought — never a follow-up.
    admin
      .from('event_tickets')
      .select('buyer_profile_id')
      .eq('event_id', eventId)
      .eq('status', 'succeeded'),
  ])

  const bought = new Set<string>()
  for (const t of (succeededRes.data ?? []) as { buyer_profile_id: string | null }[]) {
    if (t.buyer_profile_id) bought.add(t.buyer_profile_id)
  }

  const order: { id: string; signal: FollowUpCandidate['signal'] }[] = []
  const seen = new Set<string>()
  for (const t of (pendingRes.data ?? []) as { buyer_profile_id: string | null }[]) {
    const id = t.buyer_profile_id
    if (!id || bought.has(id) || seen.has(id)) continue
    seen.add(id)
    order.push({ id, signal: 'started_checkout' })
  }

  // Bucket 2 — RSVP'd (going/maybe) with no succeeded ticket, priced events only.
  if (priced) {
    const { data: rsvps } = await admin
      .from('event_rsvps')
      .select('profile_id, status, created_at')
      .eq('event_id', eventId)
      .in('status', ['going', 'maybe'])
      .order('created_at', { ascending: false })
    for (const r of (rsvps ?? []) as { profile_id: string | null }[]) {
      const id = r.profile_id
      if (!id || bought.has(id) || seen.has(id)) continue
      seen.add(id)
      order.push({ id, signal: 'rsvp_no_purchase' })
    }
  }

  if (order.length === 0) return []

  const profiles = await profileMap(order.map((o) => o.id))
  return order
    .map((o) => {
      const prof = profiles.get(o.id)
      if (!prof) return null
      return {
        profileId: o.id,
        displayName: prof.displayName,
        handle: prof.handle,
        avatarUrl: prof.avatarUrl,
        signal: o.signal,
      } satisfies FollowUpCandidate
    })
    .filter((c): c is FollowUpCandidate => c != null)
}

// ── helpers ──────────────────────────────────────────────────────────────────

interface ProfileLite {
  displayName: string
  handle: string
  avatarUrl: string | null
}

/** Batch-resolve profile display fields for a set of ids. */
async function profileMap(ids: string[]): Promise<Map<string, ProfileLite>> {
  const map = new Map<string, ProfileLite>()
  if (ids.length === 0) return map
  const admin = createAdminClient()
  const { data } = await admin
    .from('profiles')
    .select('id, display_name, handle, avatar_url')
    .in('id', ids)
  for (const p of (data ?? []) as {
    id: string
    display_name: string
    handle: string
    avatar_url: string | null
  }[]) {
    map.set(p.id, { displayName: p.display_name, handle: p.handle, avatarUrl: p.avatar_url })
  }
  return map
}
