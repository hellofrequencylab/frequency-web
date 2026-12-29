import 'server-only'

// EMAIL-133: what a Space's emails BROUGHT, not only who opened them.
//
// Results lead with outcomes (design handoff 12-26): RSVPs, bookings, joins and purchases, then clicks.
// This module credits each outcome to the email that led to it, read entirely from what is already
// recorded. No new table and nothing written:
//   • the send ledger (outreach_sends: one row per email to one address, with its campaign_id, or null
//     for an automatic sequence email),
//   • the clicks on those sends (space_email_events kind 'click', keyed by send_id),
//   • the Space's own outcomes: going RSVPs on its events, its bookings, its memberships and its paid
//     orders.
//
// THE RULE (last click, 7 days): an outcome is credited to the most recent click on one of THIS Space's
// emails by the same person in the 7 days before it. "Same person" is the Space contact the send went
// to, matched on profile id or on the lowercased address. An outcome with no such click is not
// credited, and a click credits at most one email per outcome. It is a floor, not a claim: someone who
// read the email and came back by typing the address is not counted, and the screen says so.
//
// TENANCY: every read is filtered on space_id (or the Space's own events). Gated like the
// deliverability panel (canReadSpaceEmail: editor+, or a staff preview), fail-safe to empty.

import { createAdminClient } from '@/lib/supabase/admin'
import { canReadSpaceEmail } from '@/lib/spaces/email-analytics'

export const OUTCOME_WINDOW_MS = 7 * 24 * 3_600_000
const LOOKBACK_DAYS = 90
const ROW_CAP = 5000

type OutcomeKind = 'rsvp' | 'booking' | 'join' | 'purchase'

interface Click { sendId: string; at: number }
interface Send { id: string; campaignId: string | null; contactId: string | null; email: string }
interface Contact { id: string; profileId: string | null; email: string | null }
interface Outcome { kind: OutcomeKind; at: number; profileId: string | null; email: string | null; cents?: number }

interface EmailOutcomeRow {
  /** The campaign the credited send belongs to; null = the Space's automatic sequence emails. */
  campaignId: string | null
  rsvps: number
  bookings: number
  joins: number
  purchases: number
  purchaseCents: number
}

const lower = (s: string | null | undefined) => (s ?? '').trim().toLowerCase() || null

/** One outcome and the click it is credited to (the last click on this Space's emails by the same person in the
 *  window before it), with the address that click's send went to. Pure; shared by the two folds below. */
function matchOutcomes(
  clicks: Click[],
  sends: Send[],
  contacts: Contact[],
  outcomes: Outcome[],
  windowMs: number,
): { outcome: Outcome; campaignId: string | null; email: string | null }[] {
  const sendById = new Map(sends.map((s) => [s.id, s]))
  const contactById = new Map(contacts.map((c) => [c.id, c]))
  // Every identity a click can be known by: the address it went to, and the contact's profile.
  const touches = new Map<string, { at: number; campaignId: string | null; email: string | null }[]>()
  const touch = (key: string | null, at: number, campaignId: string | null, email: string | null) => {
    if (!key) return
    const list = touches.get(key) ?? []
    list.push({ at, campaignId, email })
    touches.set(key, list)
  }
  for (const click of clicks) {
    const send = sendById.get(click.sendId)
    if (!send || !Number.isFinite(click.at)) continue
    const contact = send.contactId ? contactById.get(send.contactId) : undefined
    const sentTo = lower(send.email)
    touch(`e:${sentTo}`, click.at, send.campaignId, sentTo)
    if (contact?.email && lower(contact.email) !== sentTo) touch(`e:${lower(contact.email)}`, click.at, send.campaignId, sentTo)
    if (contact?.profileId) touch(`p:${contact.profileId}`, click.at, send.campaignId, sentTo)
  }
  const matched: { outcome: Outcome; campaignId: string | null; email: string | null }[] = []
  for (const outcome of outcomes) {
    if (!Number.isFinite(outcome.at)) continue
    let best: { at: number; campaignId: string | null; email: string | null } | null = null
    for (const key of [outcome.profileId ? `p:${outcome.profileId}` : null, lower(outcome.email) ? `e:${lower(outcome.email)}` : null]) {
      for (const t of (key && touches.get(key)) || []) {
        if (t.at > outcome.at || outcome.at - t.at > windowMs) continue
        if (!best || t.at > best.at) best = t
      }
    }
    if (best) matched.push({ outcome, campaignId: best.campaignId, email: best.email })
  }
  return matched
}

/**
 * Credit each outcome to the email whose click came last before it, within the window. Pure: the loader
 * below feeds it rows, and the test feeds it fixtures. Returns one row per credited email, most
 * credited first, with campaign-less (automatic) sends folded into one row.
 */
export function creditOutcomes(
  clicks: Click[],
  sends: Send[],
  contacts: Contact[],
  outcomes: Outcome[],
  windowMs = OUTCOME_WINDOW_MS,
): EmailOutcomeRow[] {
  const rows = new Map<string, EmailOutcomeRow>()
  for (const { outcome, campaignId } of matchOutcomes(clicks, sends, contacts, outcomes, windowMs)) {
    const id = campaignId ?? ''
    const row = rows.get(id) ?? { campaignId, rsvps: 0, bookings: 0, joins: 0, purchases: 0, purchaseCents: 0 }
    if (outcome.kind === 'rsvp') row.rsvps++
    else if (outcome.kind === 'booking') row.bookings++
    else if (outcome.kind === 'join') row.joins++
    else {
      row.purchases++
      row.purchaseCents += Math.max(0, Math.round(outcome.cents ?? 0))
    }
    rows.set(id, row)
  }
  const total = (r: EmailOutcomeRow) => r.rsvps + r.bookings + r.joins + r.purchases
  return [...rows.values()].sort((a, b) => total(b) - total(a))
}

/** EMAIL-235 (canvas S6 / S6b): the addresses one email is credited with an outcome for (they clicked it, then said
 *  yes, booked, joined or bought within the window). Everyone else who clicked it "almost booked". Lowercased. Pure. */
export function actedEmails(
  clicks: Click[],
  sends: Send[],
  contacts: Contact[],
  outcomes: Outcome[],
  campaignId: string,
  windowMs = OUTCOME_WINDOW_MS,
): Set<string> {
  const acted = new Set<string>()
  for (const m of matchOutcomes(clicks, sends, contacts, outcomes, windowMs)) {
    if (m.campaignId === campaignId && m.email) acted.add(m.email)
  }
  return acted
}

type Rows<T> = PromiseLike<{ data: T[] | null; error: unknown }>
interface Q<T> {
  select: (c: string) => Q<T>
  eq: (c: string, v: string) => Q<T>
  in: (c: string, v: string[]) => Q<T>
  or: (f: string) => Q<T>
  gte: (c: string, v: string) => Q<T>
  limit: (n: number) => Rows<T>
}

async function rows<T>(q: Rows<T>): Promise<T[]> {
  try {
    const { data, error } = await q
    return error || !data ? [] : data
  } catch {
    return []
  }
}

const ms = (iso: string | null | undefined) => (iso ? Date.parse(iso) : NaN)

interface OutcomeInputs { clicks: Click[]; sends: Send[]; contacts: Contact[]; outcomes: Outcome[]; clickedSends: number }

/** The four reads the credit folds take, over the last 90 days, all pinned to this Space. NO session gate: the
 *  callers gate (loadSpaceEmailOutcomes on canReadSpaceEmail; the follow-up audience on the send path, which only
 *  ever narrows this Space's own contacts). Null when nothing was clicked. Fail-safe. */
async function readOutcomeInputs(spaceId: string): Promise<OutcomeInputs | null> {
  const db = createAdminClient() as unknown as { from: <T>(t: string) => Q<T> }
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86_400_000).toISOString()

  const clickRows = await rows(
    db.from<{ send_id: string | null; created_at: string }>('space_email_events')
      .select('send_id, created_at').eq('space_id', spaceId).eq('kind', 'click').gte('created_at', since).limit(ROW_CAP),
  )
  if (!clickRows.length) return null
  const sendIds = [...new Set(clickRows.map((c) => c.send_id).filter((v): v is string => !!v))].slice(0, 1000)
  const sendRows = sendIds.length
    ? await rows(
        db.from<{ id: string; campaign_id: string | null; contact_id: string | null; email: string }>('outreach_sends')
          .select('id, campaign_id, contact_id, email').eq('space_id', spaceId).in('id', sendIds).limit(ROW_CAP),
      )
    : []
  const contactIds = [...new Set(sendRows.map((s) => s.contact_id).filter((v): v is string => !!v))].slice(0, 1000)
  const contactRows = contactIds.length
    ? await rows(
        db.from<{ id: string; profile_id: string | null; email: string | null }>('contacts')
          .select('id, profile_id, email').eq('space_id', spaceId).in('id', contactIds).limit(ROW_CAP),
      )
    : []

  const eventRows = await rows(
    db.from<{ id: string }>('events').select('id').or(`host_space_id.eq.${spaceId},space_id.eq.${spaceId}`).limit(ROW_CAP),
  )
  const eventIds = eventRows.map((e) => e.id).slice(0, 1000)
  const [rsvps, bookings, joins, orders] = await Promise.all([
    eventIds.length
      ? rows(
          db.from<{ profile_id: string | null; guest_email: string | null; created_at: string; status: string; approval_status: string | null }>('event_rsvps')
            .select('profile_id, guest_email, created_at, status, approval_status').in('event_id', eventIds).eq('status', 'going').gte('created_at', since).limit(ROW_CAP),
        )
      : Promise.resolve([]),
    rows(
      db.from<{ member_profile_id: string | null; guest_email: string | null; created_at: string }>('space_bookings')
        .select('member_profile_id, guest_email, created_at').eq('space_id', spaceId).gte('created_at', since).limit(ROW_CAP),
    ),
    rows(
      db.from<{ member_profile_id: string | null; created_at: string }>('space_memberships')
        .select('member_profile_id, created_at').eq('space_id', spaceId).gte('created_at', since).limit(ROW_CAP),
    ),
    rows(
      db.from<{ buyer_profile_id: string | null; guest_email: string | null; amount_cents: number | null; paid_at: string | null }>('commerce_orders')
        .select('buyer_profile_id, guest_email, amount_cents, paid_at').eq('owner_space_id', spaceId).eq('status', 'paid').gte('created_at', since).limit(ROW_CAP),
    ),
  ])

  const outcomes: Outcome[] = [
    ...rsvps.filter((r) => r.approval_status !== 'pending').map((r) => ({ kind: 'rsvp' as const, at: ms(r.created_at), profileId: r.profile_id, email: r.guest_email })),
    ...bookings.map((b) => ({ kind: 'booking' as const, at: ms(b.created_at), profileId: b.member_profile_id, email: b.guest_email })),
    ...joins.map((j) => ({ kind: 'join' as const, at: ms(j.created_at), profileId: j.member_profile_id, email: null })),
    ...orders.map((o) => ({ kind: 'purchase' as const, at: ms(o.paid_at), profileId: o.buyer_profile_id, email: o.guest_email, cents: o.amount_cents ?? 0 })),
  ]
  return {
    clicks: clickRows.filter((c) => c.send_id).map((c) => ({ sendId: c.send_id as string, at: ms(c.created_at) })),
    sends: sendRows.map((s) => ({ id: s.id, campaignId: s.campaign_id, contactId: s.contact_id, email: s.email })),
    contacts: contactRows.map((c) => ({ id: c.id, profileId: c.profile_id, email: c.email })),
    outcomes,
    clickedSends: new Set(clickRows.map((c) => c.send_id)).size,
  }
}

/** A Space's credited outcomes over the last 90 days, with each campaign's subject. Gated, fail-safe. */
export async function loadSpaceEmailOutcomes(
  spaceId: string,
): Promise<{ rows: (EmailOutcomeRow & { subject: string | null })[]; clicks: number }> {
  const empty = { rows: [], clicks: 0 }
  if (!spaceId || !(await canReadSpaceEmail(spaceId))) return empty
  const input = await readOutcomeInputs(spaceId)
  if (!input) return empty
  const db = createAdminClient() as unknown as { from: <T>(t: string) => Q<T> }
  const credited = creditOutcomes(input.clicks, input.sends, input.contacts, input.outcomes)
  const campaignIds = credited.map((r) => r.campaignId).filter((v): v is string => !!v)
  const subjects = campaignIds.length
    ? await rows(db.from<{ id: string; subject: string | null }>('campaigns').select('id, subject').eq('space_id', spaceId).in('id', campaignIds).limit(200))
    : []
  const subjectById = new Map(subjects.map((s) => [s.id, s.subject]))
  return {
    rows: credited.map((r) => ({ ...r, subject: r.campaignId ? subjectById.get(r.campaignId) ?? null : null })),
    clicks: input.clickedSends,
  }
}

/** EMAIL-235: the addresses one of this Space's emails is credited with an outcome for (see actedEmails). No
 *  session gate (see readOutcomeInputs): the Results read gates before it, and the follow-up audience only narrows.
 *  Null when it cannot be read; an empty set when nobody acted. */
export async function campaignActedEmails(spaceId: string, campaignId: string): Promise<Set<string> | null> {
  if (!spaceId || !campaignId) return null
  try {
    const input = await readOutcomeInputs(spaceId)
    if (!input) return new Set()
    return actedEmails(input.clicks, input.sends, input.contacts, input.outcomes, campaignId)
  } catch {
    return null
  }
}
