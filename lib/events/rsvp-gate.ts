// The RSVP gate (ADR-1174, ADR-1175), shared by every member path that takes a seat: the
// toggle / status / plus-one actions in app/(main)/events/actions.ts and the depth sheet in
// app/(main)/events/[slug]/social-actions.ts. SCAN-697: it used to be private to actions.ts, so
// the depth sheet wrote a going row with any number of plus-ones into a cancelled, finished or
// closed event. One module, one answer.

import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/database.types'
import { isEventPast, resolveZone } from '@/lib/time/zone'
import { rsvpWindowStateFromDetails } from '@/lib/events/rsvp-window'

// Capacity-neutral headcount the host cares about: how many guests a confirmed attendee is
// bringing. Clamped to [0, MAX_PLUS_ONES] on every path that writes it.
export const MAX_PLUS_ONES = 5

/**
 * The two answers a caller needs. `open` is the hard gate — a cancelled or finished event takes
 * nothing at all. `windowOpen` gates JOINING only: a host's booking window stops new answers, it
 * does not trap the people who already answered. Somebody who said yes must always be able to say
 * no, or "close RSVPs" quietly becomes "lock the guest list", which is a different feature and one
 * nobody asked for.
 */
export interface RsvpGate { open: boolean; windowOpen: boolean }
export const CLOSED_FOR_RSVP: RsvpGate = { open: false, windowOpen: false }

/** The client the gate reads with. The callers (app/(main)/events/actions.ts and the depth sheet)
 *  already hold the service-role client, because the gate must SEE a cancelled, removed or
 *  non-member-circle event in order to refuse it; this module takes that client rather than
 *  minting its own, so the RLS-bypass surface stays exactly where it was (check:admin-client). */
export type RsvpGateDb = SupabaseClient<Database>

export interface RsvpEventRow {
  id: string
  is_cancelled: boolean | null
  starts_at: string
  ends_at: string | null
  time_zone: string | null
  details: unknown
}

export async function eventOpenForRsvp(db: RsvpGateDb, eventId: string): Promise<RsvpGate> {
  const loaded = await loadRsvpEvent(db, eventId)
  if (!loaded) return CLOSED_FOR_RSVP
  const { ev, zone } = loaded
  // The host's booking window (lib/events/rsvp-window.ts). Enforced HERE and not only in the page,
  // because a control that merely hides a button is not a window (ADR-1174).
  return { open: true, windowOpen: rsvpWindowStateFromDetails(ev.details, zone) === 'open' }
}

/** The event row the gate reads, with its zone resolved. Null when the event is missing, cancelled
 *  or already over: a finished or cancelled event takes nothing, whatever the window says. */
export async function loadRsvpEvent(db: RsvpGateDb, eventId: string): Promise<{ ev: RsvpEventRow; zone: string } | null> {
  // `details` and `time_zone` sit outside the generated types, so this reads untyped and casts
  // (repo convention, ADR-246). Both are returned at runtime.
  const { data } = await db
    .from('events')
    .select('id, is_cancelled, starts_at, ends_at, time_zone, details')
    .eq('id', eventId)
    .maybeSingle()
  const ev = data as unknown as RsvpEventRow | null
  if (!ev || ev.is_cancelled) return null

  const zone = resolveZone(ev.time_zone)
  // Once the gathering is OVER there is nothing left to say you are coming to. The page has hidden
  // the controls past this point since #2319; the action never enforced it, so a stale tab or a
  // direct call still minted a seat for last month's event.
  if (isEventPast(ev.starts_at, ev.ends_at, zone)) return null
  return { ev, zone }
}

/** What the host's bell says when somebody answers. One wording for every RSVP path (LIVE-4810). */
export type HostRsvpNotice = 'rsvp_request' | 'rsvp_going'
export function hostRsvpLine(kind: HostRsvpNotice, eventTitle: string | null): string {
  const title = eventTitle?.trim() || 'your event'
  return kind === 'rsvp_request' ? `asked to join "${title}"` : `is going to "${title}"`
}

/** Why the gate said no, in the words the person sees (LIVE-4628). */
export const RSVP_EVENT_CLOSED = 'This event is over or was cancelled, so it is not taking answers.'
export const RSVP_WINDOW_CLOSED = 'RSVPs are not open right now. The event page says when they are.'

/** Is this refusal the gate's, and not a write that failed? The door and the API answer the two differently. */
export function isRsvpClosed(error: string): boolean {
  return error === RSVP_EVENT_CLOSED || error === RSVP_WINDOW_CLOSED
}
