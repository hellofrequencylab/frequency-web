// ONE SOURCE OF TRUTH FOR "DID THIS EMAIL GO OUT" (owner 2026-12-03: "Why are these all queued?" / "Why does
// marketing show no stats?"). A platform campaign writes one outreach_sends row per person as `queued` and nothing
// ever moves that row on, so every screen that read the row said Queued forever and Delivered 0. The truth is the
// Resend webhook ledger (email_events), where every event carries the campaign's id. This module turns a person's
// events for one campaign into ONE word, and every Marketing screen (the Sent list, its people list, the Control
// panel) reads that word from here, so the tabs can never disagree again.
//
// A person with a send row and no event at all never reached Resend: the send was held (the daily quota parked
// those jobs on 2026-11-17), so they read `held`, not `queued`.

/** What happened to one person's copy of one email, strongest last. */
export type DeliveryState = 'held' | 'sent' | 'delivered' | 'opened' | 'clicked' | 'bounced' | 'complained' | 'failed'

/** How the state reads to an operator. */
export const DELIVERY_STATE_LABEL: Record<DeliveryState, string> = {
  held: 'Not sent',
  sent: 'Sent',
  delivered: 'Delivered',
  opened: 'Opened',
  clicked: 'Clicked',
  bounced: 'Bounced',
  complained: 'Marked spam',
  failed: 'Failed',
}

// A problem outranks engagement (a bounce is the thing to know), and engagement outranks plain delivery.
const RANK: Record<DeliveryState, number> = {
  held: 0,
  sent: 1,
  delivered: 2,
  opened: 3,
  clicked: 4,
  failed: 5,
  bounced: 6,
  complained: 7,
}

const EVENT_TO_STATE: Record<string, DeliveryState> = {
  sent: 'sent',
  delivery_delayed: 'sent',
  delivered: 'delivered',
  opened: 'opened',
  clicked: 'clicked',
  bounced: 'bounced',
  complained: 'complained',
  failed: 'failed',
}

/** One person's state from the event types Resend recorded for them on one campaign. No events = held. PURE. */
export function deliveryStateFromEvents(eventTypes: Iterable<string>): DeliveryState {
  let best: DeliveryState = 'held'
  for (const t of eventTypes) {
    const s = EVENT_TO_STATE[t]
    if (s && RANK[s] > RANK[best]) best = s
  }
  return best
}

/** Per-email event types for one campaign, from flat event rows. Emails are lowercased. PURE. */
export function groupEventsByEmail(rows: ReadonlyArray<{ email: string | null; event_type: string }>): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>()
  for (const r of rows) {
    const email = (r.email ?? '').trim().toLowerCase()
    if (!email) continue
    const set = out.get(email) ?? new Set<string>()
    set.add(r.event_type)
    out.set(email, set)
  }
  return out
}

/** The headline numbers for one sent email: people, not raw event counts (one person opening twice is one open). */
export interface DeliveryTally {
  /** People the send was meant for (send rows, or the people Resend saw when there are no rows). */
  recipients: number
  /** People Resend accepted (anything past held). */
  sent: number
  delivered: number
  opened: number
  clicked: number
  /** Bounced, failed or marked spam. */
  problems: number
  /** Meant for, never handed to Resend. */
  held: number
}

/** Tally people for one campaign: `intended` is the send rows' emails (may be empty for an old send with no
 *  rows), `events` the per-email event types. PURE. */
export function tallyDelivery(intended: Iterable<string>, events: Map<string, Set<string>>): DeliveryTally {
  const people = new Set<string>()
  for (const e of intended) if (e.trim()) people.add(e.trim().toLowerCase())
  for (const e of events.keys()) people.add(e)
  const t: DeliveryTally = { recipients: people.size, sent: 0, delivered: 0, opened: 0, clicked: 0, problems: 0, held: 0 }
  for (const email of people) {
    const types = events.get(email) ?? new Set<string>()
    const state = deliveryStateFromEvents(types)
    if (state === 'held') {
      t.held++
      continue
    }
    t.sent++
    if (types.has('delivered')) t.delivered++
    if (types.has('opened') || types.has('clicked')) t.opened++
    if (types.has('clicked')) t.clicked++
    if (state === 'bounced' || state === 'failed' || state === 'complained') t.problems++
  }
  return t
}
