import { createAdminClient } from '@/lib/supabase/admin'
import { refundTicket } from '@/lib/billing/tickets'
import { sendEventCancelledEmail, sendEventReinstatedEmail, sendGuestEventCancelledEmail } from '@/lib/email'
import { AudienceReadError, readEveryRow, readRowsForIds } from '@/lib/audience/read-every-row'
import { resolveSendGate } from '@/lib/comms/send-gate'
import { enqueue, type JobHandler } from '@/lib/queue/outbox'
import { HOME_TZ, dayInZone, formatEventWhen, isEventPast } from '@/lib/time/zone'
import { cancelAudit, reinstateAudit } from './event-lifecycle'
import { isSeriesCadence, seriesKey, type SeriesRow } from './series'

// ── The refund is a QUEUED job, not an inline call (scan2 L6-04, LIVE-158) ─────────────────────
// Until 2026-09-05 refundAndNotifyForCancelledEvent called refundTicket() in a loop, after the
// cancel flip had already committed. A Stripe error, a connected-account balance short of the
// refund, or a crash mid-loop left the buyer charged for a cancelled event, the ticket row
// `succeeded`, and nothing queued: the firstCancel guard makes a second cancel a no-op, so there
// was no way to retry short of the Stripe dashboard. Now cancellation enqueues ONE outbox job per
// succeeded ticket and the drain (lib/queue/handlers.ts) runs runTicketRefund, which is
// idempotent (refundTicket returns ok on an already-refunded ticket without touching Stripe) and
// THROWS on a processor error so the outbox's own retry + dead-letter covers it. The Manage page
// reads countRefundsOwed to show what is still outstanding.

export const TICKET_REFUND_KIND = 'ticket_refund'

/** Outbox handler for `ticket_refund`. payload: { ticketId, eventId }. A ticket already refunded
 *  is a clean no-op; a processor refusal throws so the job retries and, past the cap, dead-letters
 *  onto the operator surface instead of vanishing. Never marks a failed refund done. */
export const runTicketRefund: JobHandler = async (payload) => {
  const ticketId = typeof payload.ticketId === 'string' ? payload.ticketId : ''
  const eventId = typeof payload.eventId === 'string' ? payload.eventId : ''
  if (!ticketId || !eventId) throw new Error('ticket_refund job missing ticketId or eventId')
  const r = await refundTicket(ticketId, eventId)
  if (r.error) throw new Error(`ticket_refund: ${r.error}`)
}

/** How many succeeded tickets a CANCELLED event still holds, i.e. refunds still owed. Zero for a
 *  live event, and zero (logged) on a failed read so the number is never invented. */
export async function countRefundsOwed(eventId: string): Promise<number> {
  const admin = createAdminClient()
  const { data: ev, error: evErr } = await admin
    .from('events')
    .select('is_cancelled')
    .eq('id', eventId)
    .maybeSingle()
  if (evErr) {
    console.error('[cancelEvent] refunds-owed event read failed', { eventId, error: evErr.message })
    return 0
  }
  if (!ev?.is_cancelled) return 0
  const { count, error } = await admin
    .from('event_tickets')
    .select('id', { count: 'exact', head: true })
    .eq('event_id', eventId)
    .eq('status', 'succeeded')
  if (error) {
    console.error('[cancelEvent] refunds-owed count failed', { eventId, error: error.message })
    return 0
  }
  return count ?? 0
}

/** One response carries at most this many rows, whatever is asked for, and says nothing about the rest. */
const ROW_CAP = 1000

/** Every row of a filtered read. A first response under the cap is the whole answer; a full one may not be, so the
 *  read starts again and walks every page. `query` makes a fresh one each time and must select `id`. Throws. */
async function everyRow(what: string, query: () => PromiseLike<{ data: unknown[] | null; error?: unknown }>): Promise<Record<string, unknown>[]> {
  const { data, error } = await query()
  if (error) throw new AudienceReadError(what)
  return (data ?? []).length < ROW_CAP ? ((data ?? []) as Record<string, unknown>[]) : readEveryRow(what, query)
}

/** How many tickets a cancel would refund, for the sentence shown before it is confirmed: paid, not already refunded,
 *  and not held by a dispute. NULL when it could not be read, so the confirm never shows an invented zero. */
export async function countTicketsToRefund(eventIds: readonly string[]): Promise<number | null> {
  try {
    const admin = createAdminClient()
    let total = 0
    for (let i = 0; i < eventIds.length; i += 200) {
      const part = eventIds.slice(i, i + 200)
      const rows = await readEveryRow('paid tickets', () =>
        admin.from('event_tickets').select('id, qty').in('event_id', part).eq('status', 'succeeded').gt('amount_cents', 0).is('disputed_at', null),
      )
      for (const r of rows) total += typeof r.qty === 'number' ? r.qty : 1
    }
    return total
  } catch (err) {
    console.error('[cancelEvent] tickets to refund could not be counted', err)
    return null
  }
}

/** The refund jobs these tickets already have, as ticket id to the state of its jobs. Throws on a failed read. */
async function refundJobStates(ticketIds: readonly string[]): Promise<Map<string, string[]>> {
  const states = new Map<string, string[]>()
  const jobs = await readRowsForIds('refund jobs', ticketIds, (part) =>
    createAdminClient().from('notification_queue').select('payload, status').eq('kind', TICKET_REFUND_KIND).in('payload->>ticketId', part),
  )
  for (const job of jobs) {
    const ticketId = (job.payload as { ticketId?: unknown } | null)?.ticketId
    if (typeof ticketId === 'string') states.set(ticketId, [...(states.get(ticketId) ?? []), String(job.status)])
  }
  return states
}

/** A cancel queues its own refunds within moments. The sweep leaves it this long before stepping in. */
const SWEEP_AFTER_MS = 15 * 60_000
/** And it only steps in on a recent cancel. An older one may have been settled by hand, outside this app, so moving
 *  that money is a person's decision: those tickets are counted in the log and left alone. */
const SWEEP_WITHIN_MS = 7 * 24 * 60 * 60_000

/**
 * THE BACKSTOP (LIVE-4623). A cancel that could not read its tickets, or died part way, left them paid with no refund
 * queued and no second chance, because a cancelled event cannot be cancelled again. This finds every paid ticket on an
 * event cancelled in the last week with no refund job at all and queues one. It is keyed by ticket, so two passes queue it once. A
 * ticket whose job ran out of tries keeps that job, for a person to look at. Rides the reconcile-transfers cron.
 */
export async function queueMissingTicketRefunds(opts: { limit: number; exhausted?: () => boolean }): Promise<{ queued: number; failed: number }> {
  const before = Date.now() - SWEEP_AFTER_MS
  const rows = (await readEveryRow('tickets on cancelled events', () =>
    createAdminClient()
      .from('event_tickets')
      .select('id, event_id, events!inner ( is_cancelled, cancelled_at )')
      .eq('status', 'succeeded')
      .gt('amount_cents', 0)
      .is('disputed_at', null)
      .not('stripe_payment_intent_id', 'is', null)
      .eq('events.is_cancelled', true),
  )) as unknown as { id: string; event_id: string; events: { cancelled_at: string | null } }[]
  const settled = rows.filter((r) => !r.events.cancelled_at || Date.parse(r.events.cancelled_at) < before)
  const known = await refundJobStates(settled.map((r) => r.id))
  const since = Date.now() - SWEEP_WITHIN_MS
  const owed = settled.filter((r) => r.events.cancelled_at && Date.parse(r.events.cancelled_at) >= since)
  const old = settled.filter((r) => !owed.includes(r) && !known.has(r.id)).length
  if (old) console.warn('[ticket refunds] older cancelled events hold paid tickets with no refund queued; a person decides', { tickets: old })

  let queued = 0
  let failed = 0
  for (const ticket of owed) {
    if (known.has(ticket.id)) continue
    if (queued + failed >= opts.limit || opts.exhausted?.()) break
    try {
      await enqueue(TICKET_REFUND_KIND, { ticketId: ticket.id, eventId: ticket.event_id }, { dedupeKey: `ticket_refund:${ticket.id}` })
      queued += 1
    } catch (err) {
      failed += 1
      console.error('[ticket refunds] missing refund not queued', { ticketId: ticket.id, eventId: ticket.event_id, err })
    }
  }
  if (queued || failed) console.warn('[ticket refunds] queued refunds a cancel had missed', { queued, failed })
  return { queued, failed }
}

interface CancelTicketRow {
  id: string
  /** 0 on a comp: a ticket the host gave away, with nothing to refund. */
  amount_cents?: number | null
  buyer_profile_id: string | null
  /** Set on a GUEST ticket (#2556): a card and an address, no account. Null on a member's ticket. */
  guest_email: string | null
}

interface CancelEventMeta {
  title: string
  slug: string
  starts_at: string
  time_zone: string | null
}

/** Resolve a profile's email + display name (email lives on the auth user, not the
 *  profile). Returns null when there's no deliverable address. */
export async function resolveRecipient(
  admin: ReturnType<typeof createAdminClient>,
  profileId: string,
): Promise<{ email: string; name: string } | null> {
  const { data: profile } = await admin
    .from('profiles')
    .select('display_name, auth_user_id')
    .eq('id', profileId)
    .maybeSingle()
  if (!profile?.auth_user_id) return null
  const { data: { user } } = await admin.auth.admin.getUserById(profile.auth_user_id)
  if (!user?.email) return null
  return { email: user.email, name: profile.display_name ?? 'there' }
}

/** Refund every paid ticket for a just-cancelled event, then notify paid attendees
 *  (refunded) and free RSVP'd attendees (cancelled). MONEY-SAFE:
 *   • refundTicket() is idempotent (already-refunded → ok) and frees inventory via
 *     recordTicketRefund — we never reimplement the Stripe unwind here.
 *   • Refunds run sequentially; one failure is logged + collected, never aborts the
 *     rest (a single bad charge can't strand the other attendees' money).
 *   • Email is best-effort and enqueued (durable outbox), so a mail hiccup never
 *     rolls back a refund; sends respect email_events prefs + suppression like every
 *     other transactional event email.
 *  Callers MUST invoke this only on the live → cancelled transition (guarding the
 *  update so a re-cancel returns zero rows), so it's not re-run (no double-email) on
 *  a repeated cancel.
 *
 *  2026-09-05 (scan2 L6-04): the second bullet is retired. Refunds no longer run here at all;
 *  each succeeded ticket becomes one `ticket_refund` outbox job (see the header), so a failure
 *  is retried by the drain rather than "logged + collected" and forgotten. The buyer email is
 *  still enqueued here, per buyer, exactly as before. */
export async function refundAndNotifyForCancelledEvent(eventId: string): Promise<void> {
  const admin = createAdminClient()
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'https://frequencylocal.com'

  const { data: eventData } = await admin
    .from('events')
    .select('title, slug, starts_at, time_zone')
    .eq('id', eventId)
    .maybeSingle()
  const event = eventData as CancelEventMeta | null
  if (!event) return
  const eventUrl = `${appUrl}/events/${event.slug}`
  // The when-line goes into an email, so the LABEL has to be true, not just the digits.
  // starts_at holds the host's wall clock as UTC parts (lib/time/zone.ts), and the old local
  // formatter labelled those parts "UTC" — a 7pm Pacific event read "7:00 PM UTC", so anyone who
  // converted it landed seven hours out. The shared formatter renders the same wall clock and
  // labels it with the event's OWN zone abbrev.
  const whenAbsolute = formatEventWhen(event.starts_at, event.time_zone)

  // ── 1. Refund every succeeded ticket (idempotent + frees inventory) ──────────
  // `event_tickets` isn't in the generated DB types yet → untyped-client cast
  // (the lib/billing/* convention).
  // 2026-09-05 (scan2 L6-04): event_tickets IS in lib/database.types.ts now; the cast below is
  // harmless and left as is. "refund" here now means "enqueue the refund job". The read is
  // checked for its error: a failed read must not look like an event with no tickets.
  // LIVE-315: `guest_email` is read beside the buyer. A guest ticket has a null buyer, so before
  // this read carried the address it was enqueued for refund (identity-blind, so that worked) and
  // then fell out of every notify leg. The refund ran; the email never sent.
  // LIVE-4623: every page is read, and a read that fails leaves the refunds to queueMissingTicketRefunds.
  const allTickets = (await everyRow('tickets of a cancelled event', () =>
    admin
      .from('event_tickets')
      .select('id, buyer_profile_id, guest_email, amount_cents')
      .eq('event_id', eventId)
      .eq('status', 'succeeded'),
  ).catch((err) => {
    // Anything but a refused read still reaches the caller, which a series cancel reports by date.
    if (!(err instanceof AudienceReadError)) throw err
    console.error('[cancelEvent] ticket read failed; the refund sweep will queue these', { eventId, err })
    return []
  })) as unknown as CancelTicketRow[]
  const tickets = allTickets.filter((t) => t.amount_cents !== 0)

  const refundedBuyerIds = new Set<string>()
  /** Guest ticket addresses whose refund was queued, lower-cased so one address held two ways
   *  (a ticket and an RSVP row, or two tickets) is told once. */
  const refundedGuestEmails = new Set<string>()
  const failures: { ticketId: string; error: string }[] = []

  for (const ticket of tickets) {
    try {
      await enqueue(TICKET_REFUND_KIND, { ticketId: ticket.id, eventId })
      if (ticket.buyer_profile_id) refundedBuyerIds.add(ticket.buyer_profile_id)
      else if (ticket.guest_email) refundedGuestEmails.add(ticket.guest_email.trim().toLowerCase())
    } catch (err) {
      // enqueue throws when the outbox insert is refused. The ticket stays `succeeded`, so it
      // still shows on the Manage page as a refund owed; nothing here pretends otherwise.
      failures.push({ ticketId: ticket.id, error: String(err) })
      console.error('[cancelEvent] refund enqueue failed', { eventId, ticketId: ticket.id, err })
    }
  }

  if (failures.length) {
    console.error('[cancelEvent] refund enqueue summary', {
      eventId,
      total: tickets.length,
      queued: tickets.length - failures.length,
      failed: failures.length,
    })
  }

  // ── 2. Notify refunded buyers (best-effort, never blocks/rolls back a refund) ─
  // Both legs below gate through the ONE seam (ADR-169), not the bare preference read they used:
  // that read skipped suppression, so a bounced address was still written to (meta-scan B9 H6).
  // The address is resolved first so suppression can see it. No subject: a cancellation of an
  // event the member RSVP'd to is about their own seat, not a Circle they may have muted.
  for (const buyerId of refundedBuyerIds) {
    try {
      const recipient = await resolveRecipient(admin, buyerId)
      if (!recipient) continue
      if (!(await resolveSendGate(buyerId, 'email', 'events', { email: recipient.email })).allowed) continue
      await sendEventCancelledEmail({
        to: recipient.email,
        recipientName: recipient.name,
        recipientProfileId: buyerId,
        eventTitle: event.title,
        whenAbsolute,
        eventUrl,
        refunded: true,
      })
    } catch (err) {
      console.error('[cancelEvent] notify (refunded) failed', { eventId, buyerId, err })
    }
  }

  // ── 2b. Notify refunded GUEST ticket holders (LIVE-315). No resolveRecipient and no
  // resolveSendGate: both key on a profile, and a guest has neither a preferences row nor an
  // auth.users record. The address IS the row, and it is the only way to reach them; suppression
  // still applies inside sendRawEmail at drain time. No location is rendered in this message, so a
  // hidden address (ADR-854) cannot leak through it.
  for (const guestEmail of refundedGuestEmails) {
    try {
      await sendGuestEventCancelledEmail({
        to: guestEmail,
        guestName: null,
        eventTitle: event.title,
        whenAbsolute,
        eventUrl,
        refunded: true,
      })
    } catch (err) {
      console.error('[cancelEvent] notify (guest refunded) failed', { eventId, err })
    }
  }

  // ── 3. Notify free RSVP'd attendees (no money — just "the event was cancelled").
  // Skip anyone we already emailed as a refunded buyer to avoid a duplicate note.
  const rsvpData = await everyRow('RSVPs of a cancelled event', () =>
    admin
      .from('event_rsvps')
      .select('id, profile_id, guest_email, guest_name')
      .eq('event_id', eventId)
      // The waitlist too: every waitlist email promises "we'll let you know", and until now a
      // cancelled event told them nothing.
      .in('status', ['going', 'waitlist']),
  ).catch((err) => {
    console.error('[cancelEvent] RSVP read failed; these people were not told', { eventId, err })
    return []
  })

  // Two identities, two legs. `profile_id` is nullable since 20270303000000 and this cast used to
  // claim `string`, so a guest's NULL was passed straight into shouldSend() and resolveRecipient(),
  // both typed for a real id. The practical effect was worse than the type lie: a guest holding a
  // confirmed seat was NEVER TOLD the event was cancelled, even though we hold their address and it
  // is the only way to reach them. They would have turned up.
  const rsvpRows = rsvpData as unknown as {
    profile_id: string | null; guest_email: string | null; guest_name: string | null
  }[]
  // Somebody holding a ticket the host gave them is told too, with no word of a refund.
  for (const t of allTickets) {
    if (t.amount_cents === 0) rsvpRows.push({ profile_id: t.buyer_profile_id, guest_email: t.buyer_profile_id ? null : t.guest_email, guest_name: null })
  }
  const rsvpProfileIds = new Set(
    rsvpRows.map((r) => r.profile_id).filter((id): id is string => typeof id === 'string'),
  )
  const toldGuests = new Set(refundedGuestEmails)

  for (const profileId of rsvpProfileIds) {
    if (refundedBuyerIds.has(profileId)) continue
    try {
      const recipient = await resolveRecipient(admin, profileId)
      if (!recipient) continue
      if (!(await resolveSendGate(profileId, 'email', 'events', { email: recipient.email })).allowed) continue
      await sendEventCancelledEmail({
        to: recipient.email,
        recipientName: recipient.name,
        recipientProfileId: profileId,
        eventTitle: event.title,
        whenAbsolute,
        eventUrl,
        refunded: false,
      })
    } catch (err) {
      console.error('[cancelEvent] notify (rsvp) failed', { eventId, profileId, err })
    }
  }

  // ── 4. Notify signed-out guests who RSVP'd. Same carve-out as leg 2b: no shouldSend and no
  // resolveRecipient, the address IS the row, suppression applies at drain time.
  //
  // Dedupe against refundedGuestEmails, not refundedBuyerIds. Until #2556 a buyer was a member by
  // construction, so this leg could not overlap with leg 2. A guest can now hold a ticket AND an
  // RSVP row under one address; leg 2b already told them, with the refund, so they are skipped here.
  for (const row of rsvpRows) {
    const guestEmail = row.guest_email
    if (!guestEmail) continue
    if (toldGuests.has(guestEmail.trim().toLowerCase())) continue
    toldGuests.add(guestEmail.trim().toLowerCase())
    try {
      await sendGuestEventCancelledEmail({
        to: guestEmail,
        guestName: row.guest_name,
        eventTitle: event.title,
        whenAbsolute,
        eventUrl,
      })
    } catch (err) {
      console.error('[cancelEvent] notify (guest) failed', { eventId, err })
    }
  }
}

/**
 * Put a cancelled event back on, and tell the people who were told it was off (LIVE-4624). Every reinstate path calls
 * this. The write only lands on a cancelled event, so a second press tells nobody twice. Refunds already queued are not
 * stopped: the money was promised, so a buyer whose refund is going through hears that they need a new ticket.
 * AUTHORIZATION: the caller has already checked that this person may edit the event.
 */
export async function reinstateCancelledEvent(eventId: string): Promise<{ error?: string }> {
  const admin = createAdminClient()
  const refused = { error: 'Could not reinstate the event. Try again.' }
  // Read before the write, which clears when it was cancelled.
  const { data: event, error: readError } = await admin
    .from('events')
    .select('title, slug, starts_at, ends_at, time_zone, cancelled_at')
    .eq('id', eventId)
    .maybeSingle()
  if (readError || !event) return refused
  const { data: flipped, error } = await admin
    .from('events')
    .update(reinstateAudit())
    .eq('id', eventId)
    .eq('is_cancelled', true)
    .select('id')
  if (error) return refused
  if (!flipped?.length || isEventPast(event.starts_at, event.ends_at, event.time_zone)) return {}
  try {
    await tellPeopleItIsBackOn(eventId, { ...event, starts_at: event.starts_at ?? '' })
  } catch (err) {
    console.error('[reinstateEvent] back on, but not everybody was told', { eventId, err })
  }
  return {}
}

async function tellPeopleItIsBackOn(eventId: string, event: CancelEventMeta & { cancelled_at: string | null }): Promise<void> {
  const admin = createAdminClient()
  const [ticketRows, rsvpRows] = await Promise.all([
    readEveryRow('tickets of a reinstated event', () =>
      admin.from('event_tickets').select('id, buyer_profile_id, guest_email, amount_cents, status, refunded_at').eq('event_id', eventId).in('status', ['succeeded', 'refunded']),
    ),
    readEveryRow('RSVPs of a reinstated event', () =>
      admin.from('event_rsvps').select('id, profile_id, guest_email, guest_name').eq('event_id', eventId).in('status', ['going', 'waitlist']),
    ),
  ])
  const tickets = ticketRows as unknown as (CancelTicketRow & { status: string; refunded_at: string | null })[]
  const held = tickets.filter((t) => t.status === 'succeeded')
  const jobs = await refundJobStates(held.filter((t) => t.amount_cents !== 0).map((t) => t.id))
  /** Its refund is still to come: a job that ran out of tries is not going to send one. */
  const refundOnItsWay = (id: string) => (jobs.get(id) ?? []).some((state) => state !== 'failed')

  interface Person { profileId: string | null; email: string | null; name: string | null; refunded: boolean }
  const people = new Map<string, Person>()
  const add = (p: Person) => {
    const key = p.profileId ?? p.email?.trim().toLowerCase()
    // First word wins, and refunded tickets go in first: that person most needs to hear about the ticket.
    if (key && !people.has(key)) people.set(key, p)
  }
  const holder = (t: CancelTicketRow, refunded: boolean): Person => ({
    profileId: t.buyer_profile_id, email: t.buyer_profile_id ? null : t.guest_email, name: null, refunded,
  })
  for (const t of tickets) {
    // Refunded by this cancel, not weeks before it for some other reason.
    const byThisCancel = t.status === 'refunded' && !!event.cancelled_at && !!t.refunded_at && Date.parse(t.refunded_at) >= Date.parse(event.cancelled_at)
    if (byThisCancel || (t.status === 'succeeded' && refundOnItsWay(t.id))) add(holder(t, true))
  }
  for (const t of held) add(holder(t, false))
  for (const r of rsvpRows as unknown as { profile_id: string | null; guest_email: string | null; guest_name: string | null }[]) {
    add({ profileId: r.profile_id, email: r.profile_id ? null : r.guest_email, name: r.guest_name, refunded: false })
  }

  const eventUrl = `${process.env.NEXT_PUBLIC_APP_URL ?? 'https://frequencylocal.com'}/events/${event.slug}`
  const whenAbsolute = formatEventWhen(event.starts_at, event.time_zone)
  for (const person of people.values()) {
    try {
      let to = person.email
      let name = person.name
      if (person.profileId) {
        const recipient = await resolveRecipient(admin, person.profileId)
        if (!recipient) continue
        if (!(await resolveSendGate(person.profileId, 'email', 'events', { email: recipient.email })).allowed) continue
        to = recipient.email
        name = recipient.name
      }
      if (!to) continue
      await sendEventReinstatedEmail({ to, recipientName: name, recipientProfileId: person.profileId, eventTitle: event.title, whenAbsolute, eventUrl, refunded: person.refunded })
    } catch (err) {
      console.error('[reinstateEvent] notify failed', { eventId, err })
    }
  }
}

// ── SERIES-CANCEL (LIVE-198 · EVENTS-SERIES-BUILD-PLAN §11.1) ─────────────────────────────────
//
// Recurrence is MATERIALISED (ADR-007): every date of a repeating event is its own `events` row
// carrying `parent_event_id`. Until now `cancel` only ever addressed ONE row, so "stop this series"
// was N separate operator actions, each independently flipping a flag and fanning out refunds.
// Measured on production 2026-09-07: 18 of 21 upcoming events are series children and two Spaces
// each carry a 9-occurrence series, so the honest cost of the missing action was nine irreversible
// money-moving clicks with no way to tell, mid-way, which ones had landed.
//
// FOUR RULINGS THIS CODE MAKES, because a bulk irreversible money path may not leave them implicit:
//
//   1. FUTURE ONLY. An occurrence that has already happened is never touched. Refunding a gathering
//      that took place is money out for value delivered, and it is not what "cancel this series"
//      means (the plan's own copy is "Cancel every date still to come"). "Already happened" is
//      isEventPast(starts_at, ends_at, time_zone) — the repo's ONE past predicate, which resolves
//      the stored wall clock through the event's own zone. It is NOT a `new Date()` compare against
//      `starts_at`: that column holds the host's wall clock kept as UTC PARTS, so a raw compare
//      drops tonight's 7pm gathering after 5pm Pacific (lib/time/zone.ts).
//
//   2. AN ALREADY-CANCELLED OCCURRENCE IS A NO-OP, NEVER A SECOND REFUND. Two guards, belt and
//      braces: the loop skips a row it read as cancelled, and the write itself is the same
//      `.eq('is_cancelled', false)` + `.select('id')` transition guard every single-event cancel
//      path uses — so a row someone else cancelled between our read and our write returns zero
//      rows and fans out nothing.
//
//   3. IDEMPOTENT under a double-click or a redelivered retry, by that same guard: the second run
//      flips zero rows and therefore enqueues zero refunds. UPDATE ... WHERE is_cancelled = false
//      is atomic per row in Postgres, so of two concurrent runs exactly one owns each flip.
//
//   4. THE FLIP IS PER-OCCURRENCE, NOT ONE BULK STATEMENT, AND THE RESULT IS REPORTED. This is
//      deliberate and it is the opposite of what "atomic" would suggest, for one reason: a bulk
//      flip that succeeds and then dies part-way through the fan-out leaves the remaining
//      occurrences cancelled with no refund queued, and ruling 2's guard then makes them
//      permanently unreachable — the exact LIVE-158 failure, at series scale. Flipping one row and
//      fanning it out before touching the next means a crash leaves later occurrences UNTOUCHED
//      and trivially retryable. One occurrence's failure never aborts the rest, and every
//      occurrence lands in exactly one bucket of SeriesCancelResult so the operator can see which
//      of the nine went through. Refunds themselves stay where LIVE-161 put them: one retried,
//      dead-lettered `ticket_refund` outbox job per succeeded ticket. Nothing here refunds inline.

/** Hard ceiling on the occurrences one series-cancel will consider. The recurrence cron keeps a
 *  60-day horizon warm, so a daily series is ~61 rows; a run that hits this cap sets `truncated`
 *  rather than silently doing half the job. */
export const MAX_SERIES_CANCEL = 400

/** The id is interpolated into a PostgREST `.or()` filter, so this is the sanitizer too (the same
 *  rule as lib/events/series-dates.ts and lib/events/circle-upcoming.ts). */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export interface SeriesOccurrence {
  id: string
  slug: string | null
  startsAt: string | null
  endsAt: string | null
  timeZone: string | null
  isCancelled: boolean
}

interface SeriesCancelPlan {
  /** parent_event_id ?? id — the one series key (lib/events/series.ts). */
  seriesKey: string | null
  /** True when this row really is part of a repeating event, so a caller can decide whether to
   *  offer the control at all. A one-off is a series of one and cancels fine, but showing a member
   *  or operator "cancel every date" on a single date is a lie. */
  recurring: boolean
  /** Occurrences that have not happened yet, earliest first, cancelled ones included. */
  upcoming: SeriesOccurrence[]
  /** Of `upcoming`, the ones a cancel would actually flip. This is the number a button may show. */
  cancellable: number
  truncated: boolean
}

export interface SeriesCancelResult {
  seriesKey: string | null
  /** Upcoming occurrences examined (past ones are never counted: they are out of scope, not skipped). */
  considered: number
  /** Flipped live → cancelled by THIS call, and therefore fanned out exactly once. */
  cancelled: string[]
  /** Already cancelled when we looked, or won by a concurrent cancel. No refund, no email. */
  alreadyCancelled: string[]
  /** Skipped because the caller may not edit that occurrence (a host transfer can split a series). */
  unauthorized: string[]
  /** The flip itself was refused. Nothing was cancelled and no money moved. */
  failed: { id: string; error: string }[]
  /** 🔴 Cancelled, but the refund/notify fan-out threw. Re-running will not retry these, because of
   *  the transition guard; queueMissingTicketRefunds queues their refunds on its next pass, and
   *  countRefundsOwed on the event's Manage page shows what is outstanding meanwhile. Logged too. */
  fanoutFailed: string[]
  truncated: boolean
}

/** The SQL floor for the occurrence read. Deliberately two days BELOW the community's wall-clock
 *  day: `starts_at` is a wall clock in the event's OWN zone, which can sit up to ~14h either side
 *  of the home zone, and the precise "has it happened" call is made in JS by isEventPast. A floor
 *  that is merely wide costs a couple of rows; a floor that is tight drops a live date. */
function seriesReadFloor(now: Date): string {
  const day = dayInZone(now, HOME_TZ)
  const back = new Date(`${day}T00:00:00.000Z`)
  back.setUTCDate(back.getUTCDate() - 2)
  return back.toISOString()
}

/** Every occurrence of the series `eventId` belongs to that has not happened yet.
 *  THROWS on a failed read: an unreadable series must never look like a series with no dates —
 *  that reading would make a cancel silently do nothing and report success. */
export async function loadSeriesCancelPlan(
  eventId: string,
  now: Date = new Date(),
): Promise<SeriesCancelPlan> {
  const empty: SeriesCancelPlan = { seriesKey: null, recurring: false, upcoming: [], cancellable: 0, truncated: false }
  const admin = createAdminClient()

  const { data: seedRow, error: seedErr } = await admin
    .from('events')
    .select('id, starts_at, parent_event_id, recurrence_type')
    .eq('id', eventId)
    .maybeSingle()
  if (seedErr) throw new Error(`series cancel: event read failed: ${seedErr.message}`)
  if (!seedRow) return empty
  const seed = seedRow as SeriesRow & { recurrence_type: string | null }

  const key = seriesKey(seed)
  if (!UUID_RE.test(key)) return empty

  const { data, error } = await admin
    .from('events')
    .select('id, slug, starts_at, ends_at, time_zone, is_cancelled')
    // The anchor row itself OR any child of it. No listing gate: a private, unlisted or draft date
    // still has to be cancellable, and an already-cancelled one has to be VISIBLE here so it can be
    // reported as a no-op rather than quietly re-flipped.
    .or(`id.eq.${key},parent_event_id.eq.${key}`)
    .is('removed_at', null)
    .gte('starts_at', seriesReadFloor(now))
    .order('starts_at', { ascending: true })
    .limit(MAX_SERIES_CANCEL)
  if (error) throw new Error(`series cancel: occurrence read failed: ${error.message}`)

  const rows = (data ?? []) as Array<{
    id: string
    slug: string | null
    starts_at: string | null
    ends_at: string | null
    time_zone: string | null
    is_cancelled: boolean | null
  }>

  const upcoming: SeriesOccurrence[] = rows
    .filter((r) => r.id && !isEventPast(r.starts_at, r.ends_at, r.time_zone, now))
    .map((r) => ({
      id: r.id,
      slug: r.slug ?? null,
      startsAt: r.starts_at ?? null,
      endsAt: r.ends_at ?? null,
      timeZone: r.time_zone ?? null,
      isCancelled: r.is_cancelled === true,
    }))

  return {
    seriesKey: key,
    // A row is part of a series if it carries a parent, or it is an anchor with a real cadence, or
    // the read found siblings. The last arm covers an anchor whose cadence column was cleared but
    // whose children are still on the calendar.
    recurring: seed.parent_event_id != null || isSeriesCadence(seed.recurrence_type) || rows.length > 1,
    upcoming,
    cancellable: upcoming.filter((o) => !o.isCancelled).length,
    truncated: rows.length >= MAX_SERIES_CANCEL,
  }
}

/**
 * Cancel every date of a series that is still to come. See the four rulings above.
 *
 * `canCancel` is the caller's per-occurrence authorization. It is a CALLBACK rather than an import
 * so this module stays out of the viewer/session machinery, and it is asked PER OCCURRENCE rather
 * than once for the series because a host transfer or a scope move can split a series across two
 * owners — a caller who may edit tonight's date is not thereby entitled to cancel next month's.
 * Omitting it cancels whatever the series holds, so every exposed action must pass one.
 */
export async function cancelSeries(opts: {
  eventId: string
  actorProfileId: string | null
  reason?: string | null
  canCancel?: (occurrenceId: string) => Promise<boolean>
  now?: Date
}): Promise<SeriesCancelResult> {
  const now = opts.now ?? new Date()
  const plan = await loadSeriesCancelPlan(opts.eventId, now)
  const admin = createAdminClient()

  const result: SeriesCancelResult = {
    seriesKey: plan.seriesKey,
    considered: plan.upcoming.length,
    cancelled: [],
    alreadyCancelled: [],
    unauthorized: [],
    failed: [],
    fanoutFailed: [],
    truncated: plan.truncated,
  }

  for (const occ of plan.upcoming) {
    // Ruling 2, first guard: a date we read as cancelled is skipped before any write, so its
    // tickets are never re-enqueued for refund.
    if (occ.isCancelled) {
      result.alreadyCancelled.push(occ.id)
      continue
    }
    if (opts.canCancel && !(await opts.canCancel(occ.id))) {
      result.unauthorized.push(occ.id)
      continue
    }

    // Ruling 2, second guard + ruling 3: the transition guard. Zero rows back means somebody else
    // owns this cancellation, so we fan nothing out.
    const { data: flipped, error } = await admin
      .from('events')
      .update(cancelAudit(opts.actorProfileId, opts.reason ?? null))
      .eq('id', occ.id)
      .eq('is_cancelled', false)
      .select('id')
    if (error) {
      result.failed.push({ id: occ.id, error: error.message })
      console.error('[cancelSeries] flip failed', { seriesKey: plan.seriesKey, occurrence: occ.id, error: error.message })
      continue
    }
    if ((flipped ?? []).length === 0) {
      result.alreadyCancelled.push(occ.id)
      continue
    }

    result.cancelled.push(occ.id)
    // Ruling 4: fan out THIS date before touching the next, and never let its failure abort the
    // loop. refundAndNotifyForCancelledEvent enqueues one `ticket_refund` outbox job per succeeded
    // ticket (LIVE-161) — no Stripe call happens on this thread.
    try {
      await refundAndNotifyForCancelledEvent(occ.id)
    } catch (err) {
      result.fanoutFailed.push(occ.id)
      console.error('[cancelSeries] refund/notify fan-out failed AFTER the cancel landed', {
        seriesKey: plan.seriesKey,
        occurrence: occ.id,
        err,
      })
    }
  }

  console.warn('[cancelSeries] done', {
    seriesKey: result.seriesKey,
    considered: result.considered,
    cancelled: result.cancelled.length,
    alreadyCancelled: result.alreadyCancelled.length,
    unauthorized: result.unauthorized.length,
    failed: result.failed.length,
    fanoutFailed: result.fanoutFailed.length,
    truncated: result.truncated,
  })
  return result
}
