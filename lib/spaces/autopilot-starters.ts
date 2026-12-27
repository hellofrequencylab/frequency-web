// AUTOPILOT STARTER SET (EMAIL-134, smart email plan phase 1). The follow-ups a Space owner would
// write by hand after an RSVP or a booking, written once here so a new Space starts with them. Each
// starter is one sequence with one step, tagged with its `autopilot_kind` (unique per Space, EMAIL-132),
// and fired by an existing trigger (EMAIL-131). Every one is created in "Ask me first" (approval_mode
// 'ask'), so nothing reaches anyone until the owner says yes or 48 hours pass (lib/spaces/drip-approval.ts).
//
// TIMED TO THE MOMENT. A follow-up about an event or a booking is due relative to WHEN it happens, not
// when the person said yes: a reminder the day before, a thank-you the morning after, a check-in two
// days after the visit. So each starter names an anchor, and `starterRunAt` turns the moment into the
// enrollment's first due time. A moment that has already gone by (an RSVP made an hour before the
// event, so the day-before reminder is past) returns null and the person is not enrolled at all.
//
// The rebook nudge and the win-back need triggers that do not exist yet (a usual gap, 60 days quiet); they
// join this list with their emitters. Pure: no I/O.

import { zonedWallClockToInstant } from '@/lib/time/zone'

export type AutopilotKind = 'welcome_follower' | 'event_confirm' | 'event_reminder' | 'event_thanks' | 'booking_followup'

type Anchor =
  /** Due as soon as the person is enrolled. */
  | { kind: 'now' }
  /** Due `hours` before the event starts. */
  | { kind: 'before_event'; hours: number }
  /** Due the morning after the event ends, at `hour` o'clock in the event's own zone. */
  | { kind: 'morning_after_event'; hour: number }
  /** Due `hours` after the booked time. */
  | { kind: 'after_booking'; hours: number }

export interface AutopilotStarter {
  kind: AutopilotKind
  /** The sequence name the owner sees. */
  name: string
  trigger: 'space.followed' | 'rsvp.created' | 'booking.created'
  /** What the Space needs for this starter to be useful ('any': every Space). */
  needs: 'any' | 'events' | 'bookings'
  anchor: Anchor
  subject: string
  body: string
}

// Merge fields (lib/spaces/drip-merge.ts): a body line whose field is empty is left out, so a line that
// names the service goes away for a booking with no service name.
export const AUTOPILOT_STARTERS: readonly AutopilotStarter[] = [
  {
    // EMAIL-136: the follower read the follow note (lib/spaces/follow-note.ts) before this could start.
    kind: 'welcome_follower',
    name: 'Welcome new followers',
    trigger: 'space.followed',
    needs: 'any',
    anchor: { kind: 'now' },
    subject: 'Thanks for following',
    body: [
      'Hi {{first_name}},',
      '',
      'Thanks for following. This is where you will hear about what we have coming up: events, openings and the odd bit of news.',
      '',
      'If there is something you would like to see from us, just reply.',
    ].join('\n'),
  },
  {
    kind: 'event_confirm',
    name: 'Event: you are in',
    trigger: 'rsvp.created',
    needs: 'events',
    anchor: { kind: 'now' },
    subject: "You're in for {{event_name}}",
    body: [
      'Hi {{first_name}},',
      '',
      "You're on the list for {{event_name}}. We'll send you a reminder the day before.",
      '',
      'If your plans change, just reply and let us know.',
      '',
      'See you there.',
    ].join('\n'),
  },
  {
    kind: 'event_reminder',
    name: 'Event: reminder the day before',
    trigger: 'rsvp.created',
    needs: 'events',
    anchor: { kind: 'before_event', hours: 24 },
    subject: '{{event_name}} is tomorrow',
    body: [
      'Hi {{first_name}},',
      '',
      'A quick reminder that {{event_name}} is tomorrow. The time and the place are on the event page.',
      '',
      'Got a question? Just reply. See you soon.',
    ].join('\n'),
  },
  {
    kind: 'event_thanks',
    name: 'Event: thanks for coming',
    trigger: 'rsvp.created',
    needs: 'events',
    anchor: { kind: 'morning_after_event', hour: 9 },
    subject: 'Thanks for coming to {{event_name}}',
    body: [
      'Hi {{first_name}},',
      '',
      'Thanks for coming to {{event_name}}. It was good to have you there.',
      '',
      "The next one will be on our page. And if there's something you'd like us to do, just reply.",
    ].join('\n'),
  },
  {
    kind: 'booking_followup',
    name: 'Booking: how did it go',
    trigger: 'booking.created',
    needs: 'bookings',
    anchor: { kind: 'after_booking', hours: 48 },
    subject: 'How did it go?',
    body: [
      'Hi {{first_name}},',
      '',
      'Thanks for coming in.',
      'We hope your {{service_name}} went well.',
      '',
      'If anything comes up, just reply. When you want your next visit, you can book it on our page.',
    ].join('\n'),
  },
] as const

const BY_KIND = new Map<string, AutopilotStarter>(AUTOPILOT_STARTERS.map((s) => [s.kind, s]))

/** The starter for a stored autopilot_kind, or null (a hand-made sequence has none). Pure. */
export function autopilotStarter(kind: unknown): AutopilotStarter | null {
  return typeof kind === 'string' ? BY_KIND.get(kind) ?? null : null
}

/** The moment a starter is timed against: the event's start, end and zone, or the booked time. */
export interface StarterMoment {
  eventStartsAt?: Date | null
  eventEndsAt?: Date | null
  eventTimeZone?: string | null
  bookingStartsAt?: Date | null
}

const HOUR = 3_600_000
/** An event with no end is taken to run this long. */
const DEFAULT_EVENT_LENGTH_MS = 2 * HOUR

/** The calendar date (in `timeZone`) of an instant. */
function zonedDate(at: Date, timeZone: string): { y: number; m: number; d: number } {
  let tz = timeZone
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz })
  } catch {
    tz = 'UTC'
  }
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: 'numeric', day: 'numeric' })
    .formatToParts(at)
  const n = (type: string) => Number(parts.find((p) => p.type === type)?.value)
  return { y: n('year'), m: n('month'), d: n('day') }
}

/**
 * When a starter's email is first due for this moment, or null when it should not go at all: the moment
 * it needs is unknown, or its time has already gone by. `now` sends right away. Pure.
 */
export function starterRunAt(starter: AutopilotStarter, moment: StarterMoment, now: Date): Date | null {
  const a = starter.anchor
  if (a.kind === 'now') return now
  if (a.kind === 'after_booking') {
    const at = moment.bookingStartsAt
    if (!at || Number.isNaN(at.getTime())) return null
    return new Date(at.getTime() + a.hours * HOUR)
  }
  const start = moment.eventStartsAt
  if (!start || Number.isNaN(start.getTime())) return null
  if (a.kind === 'before_event') {
    const due = new Date(start.getTime() - a.hours * HOUR)
    // Said yes inside the window: the confirmation already says when, so no reminder on top of it.
    return due.getTime() > now.getTime() ? due : null
  }
  // morning_after_event
  const end =
    moment.eventEndsAt && !Number.isNaN(moment.eventEndsAt.getTime()) && moment.eventEndsAt > start
      ? moment.eventEndsAt
      : new Date(start.getTime() + DEFAULT_EVENT_LENGTH_MS)
  const tz = moment.eventTimeZone || 'UTC'
  const day = zonedDate(end, tz)
  const nextDay = new Date(Date.UTC(day.y, day.m - 1, day.d + 1))
  const due = zonedWallClockToInstant(nextDay.getUTCFullYear(), nextDay.getUTCMonth() + 1, nextDay.getUTCDate(), a.hour, 0, 0, tz)
  // A thank-you for an event that ended days ago reads as a form letter: only while it is still fresh.
  return due.getTime() > now.getTime() ? due : null
}

/**
 * How a starter's email is sent (EMAIL-135). An event starter is the event's host writing to that event's
 * own guests, which is the one pairing the owner ruled clears the transactional consent bar (ADR-1040:
 * lane 'event_host' with topic 'events'). Without it a guest who never opted into marketing, which is
 * nearly every guest, is skipped and the confirmation never arrives. Suppression, a hard unsubscribe, the
 * 'events' mute, caps and the one-click unsubscribe all still apply. It needs the event the enrollment is
 * about; anything else sends as marketing, exactly as before. Pure.
 */
export function starterSendLane(
  starter: AutopilotStarter | null,
  context: Record<string, unknown> | null | undefined,
): { topic: 'events'; lane: 'event_host' } | Record<string, never> {
  const eventId = typeof context?.event_id === 'string' ? context.event_id.trim() : ''
  return starter?.needs === 'events' && eventId ? { topic: 'events', lane: 'event_host' } : {}
}

/**
 * Whether a starter's earlier, finished run may start again for a new moment (EMAIL-137). A person keeps one
 * enrollment per sequence, so without this a second RSVP, the next booking or a later follow back found the
 * first, finished row and nobody heard a thing: a regular got one reminder in their life. Only a FINISHED run
 * ('done') starts again. A run still waiting keeps its moment, and a stopped run (an unsubscribe, a bounce, a
 * consent stop) never comes back. A hand-made sequence never re-arms. Pure.
 */
export function starterRearms(starter: AutopilotStarter | null, status: unknown): boolean {
  return Boolean(starter) && status === 'done'
}

/** What a Space has, for picking which starters it gets. */
export interface StarterFacts {
  hostsEvents: boolean
  takesBookings: boolean
}

/** The starters that fit a Space. A brand-new Space has neither yet, and gets every starter: they wait,
 *  doing nothing, until the first RSVP or booking. Pure. */
export function startersFor(facts: StarterFacts | null): AutopilotStarter[] {
  if (!facts) return [...AUTOPILOT_STARTERS]
  return AUTOPILOT_STARTERS.filter((s) => (s.needs === 'any' ? true : s.needs === 'events' ? facts.hostsEvents : facts.takesBookings))
}
