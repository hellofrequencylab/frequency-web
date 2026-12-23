import { admissionDelivery } from '@/lib/events/visit-delivery'
// Path B -> Path A fixtures for the first-visit milestone. Invented data only.
// Each record uses the names and value sets of the live tables (events, event_rsvps, event_tickets) and
// of the first-touch record, so a consumer can develop against them before the two branches meet.
import type { FirstTouch } from '@/lib/attribution/first-touch'

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

export const SPACE_A = id(1) // Sample Studio
export const SPACE_B = id(2) // Sample Studio West
export const HOST = id(11)
export const MEMBER = id(12) // Local Member

/** One row per OCCURRENCE. A repeating series is many rows joined by parent_event_id, so `id` alone names
 *  the occurrence. starts_at and ends_at hold the venue's WALL CLOCK with a zero offset, not an instant:
 *  read them through eventInstant(starts_at, time_zone) in lib/time/zone.ts. */
export const events = {
  open: {
    id: id(101), parent_event_id: null, host_space_id: SPACE_A, slug: 'sample-open-studio',
    title: 'Sample Open Studio', starts_at: '2027-03-14T18:30:00+00:00', ends_at: '2027-03-14T20:00:00+00:00',
    time_zone: 'America/Los_Angeles', capacity: 1, is_cancelled: false, cancelled_at: null,
  },
  nextOccurrence: {
    id: id(102), parent_event_id: id(101), host_space_id: SPACE_A, slug: 'sample-open-studio-2',
    title: 'Sample Open Studio', starts_at: '2027-03-21T18:30:00+00:00', ends_at: '2027-03-21T20:00:00+00:00',
    time_zone: 'America/Los_Angeles', capacity: 1, is_cancelled: false, cancelled_at: null,
  },
  cancelled: {
    id: id(103), parent_event_id: id(101), host_space_id: SPACE_A, slug: 'sample-open-studio-3',
    title: 'Sample Open Studio', starts_at: '2027-03-28T18:30:00+00:00', ends_at: '2027-03-28T20:00:00+00:00',
    time_zone: 'America/Los_Angeles', capacity: 1, is_cancelled: true, cancelled_at: '2027-03-20T17:00:00+00:00',
  },
} as const

/** A registration is named by (kind, id): 'rsvp' is an event_rsvps row, 'ticket' an event_tickets row. */
const seat = {
  event_id: events.open.id, profile_id: null as string | null, guest_email: null as string | null,
  status: 'going', approval_status: 'none', attended_at: null as string | null, attended_by: null as string | null,
}
export const seats = {
  guestGoing: { ...seat, id: id(201), guest_email: 'guest.one@example.test' },
  memberWaiting: { ...seat, id: id(202), profile_id: MEMBER, status: 'waitlist' },
  /** going + pending is a REQUEST, never a seat. */
  awaitingHost: { ...seat, id: id(203), guest_email: 'guest.two@example.test', approval_status: 'pending' },
  guestCancelled: { ...seat, id: id(201), guest_email: 'guest.one@example.test', status: 'not_going' },
  memberPromoted: { ...seat, id: id(202), profile_id: MEMBER, status: 'going' },
  memberAdmitted: { ...seat, id: id(202), profile_id: MEMBER, status: 'going', attended_at: '2027-03-15T01:35:00+00:00', attended_by: HOST },
}

/** The same visit as Path A may receive it: late, repeated and out of order. The admission key names the log entry, so
 *  a repeat changes nothing. A reversal is its own delivery and wins by `at`, not by arrival. */
export interface VisitDelivery {
  key: string
  type: 'registered' | 'cancelled' | 'admitted' | 'admission_reversed'
  eventId: string
  seat: { kind: 'rsvp' | 'ticket'; id: string }
  at: string
}
const open = { eventId: events.open.id }
export const deliveries: VisitDelivery[] = [
  { ...open, key: `registered:rsvp:${id(201)}`, type: 'registered', seat: { kind: 'rsvp', id: id(201) }, at: '2027-03-10T18:00:00Z' },
  { ...open, key: `registered:rsvp:${id(202)}`, type: 'registered', seat: { kind: 'rsvp', id: id(202) }, at: '2027-03-10T18:05:00Z' },
  { ...open, key: `cancelled:rsvp:${id(201)}`, type: 'cancelled', seat: { kind: 'rsvp', id: id(201) }, at: '2027-03-12T18:00:00Z' },
  admissionDelivery({ id: 7, event_id: open.eventId, seat_kind: 'rsvp', seat_id: id(202), type: 'admitted', at: '2027-03-15T01:35:00Z' }),
]

/** The anonymous source. No name, email, profile id, IP address or place. Null means UNKNOWN: a consumer
 *  stores unknown, never 'direct' and never a guess from another field. */
export const referrals: { scanned: FirstTouch; missing: null } = {
  scanned: { ts: '2027-03-09T17:00:00.000Z', landing: '/q/sample-poster', code: 'sample-poster', utm: { source: 'qr_scan', campaign: 'sample-spring' } },
  missing: null,
}
