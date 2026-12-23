import 'server-only'

import { after } from 'next/server'
import { promoteFromWaitlist } from '@/lib/events/capacity'
import { eventOpenForRsvp, type RsvpGateDb } from '@/lib/events/rsvp-gate'
import { notifyPromotedSeat } from '@/lib/events/waitlist-notify'
import { checkEventGuestMeter } from '@/lib/spaces/counted-meters'

// A BIGGER ROOM IS A SEAT OPENING UP (LIVE-4627). The waitlist promises "if a spot opens up we'll move you
// in", and until now only somebody leaving kept that promise: a host who raised the size left everyone waiting.
//
// Seats are handed out one at a time by promoteFromWaitlist, so its guarantees hold here too: the queue's own
// order, a pending request is never let in, a person is moved by one caller only (so one notice, however many
// saves run at once), and the capacity trigger counts under the event's lock, so a newcomer who takes the
// seat first leaves that person on the waitlist and never overfills the room.

/** More people than this wait for the next change. It only bounds a runaway loop. */
const MOST_AT_ONCE = 1000

/** Did this edit make room? No limit at all is the most room there is. */
export function capacityRose(before: number | null | undefined, now: number | null): boolean {
  if (before === null || before === undefined) return false
  return now === null || now > before
}

/** Move people up until the event, or the host's plan, is full. Returns how many moved. The caller hands in the
 *  service-role client it already holds (see RsvpGateDb). */
export async function fillFromWaitlist(db: RsvpGateDb, eventId: string): Promise<number> {
  if (!(await eventOpenForRsvp(db, eventId)).open || (await sellsTickets(db, eventId))) return 0
  let moved = 0
  while (moved < MOST_AT_ONCE && (await checkEventGuestMeter(eventId)).ok) {
    const seat = await promoteFromWaitlist(eventId)
    if (!seat) break
    moved += 1
    await notifyPromotedSeat(seat, eventId)
  }
  return moved
}

/** On an event that sells tickets a seat comes with a ticket (private.event_sells_tickets), so nobody is handed
 *  one here. A failed read counts as selling: no seat is given away on a guess. */
async function sellsTickets(db: RsvpGateDb, eventId: string): Promise<boolean> {
  const { data: ev, error } = await db.from('events').select('join_mode, price_cents').eq('id', eventId).maybeSingle()
  if (error || !ev) return true
  if (ev.join_mode === 'rsvp') return false
  if ((ev.price_cents ?? 0) > 0) return true
  const { data: tiers, error: tierError } = await db.from('event_ticket_types').select('id').eq('event_id', eventId).eq('active', true).limit(1)
  return !!tierError || (tiers ?? []).length > 0
}

/**
 * Fill after the save has answered, so a long waitlist never holds the host's form open. `series` is set when the
 * edit also moved to the other dates of a series: it waits for that write, then fills each date still to come.
 */
export function fillWaitlistsLater(db: RsvpGateDb, eventId: string, series?: { anchorId: string; written: Promise<unknown> }): void {
  const run = async () => {
    try {
      const ids = new Set([eventId])
      if (series) {
        await series.written
        const { data, error } = await db
          .from('events')
          .select('id')
          .eq('parent_event_id', series.anchorId)
          .gte('starts_at', new Date().toISOString())
        if (error) console.error('[events waitlist fill] series read failed', { eventId, error: error.message })
        for (const date of [{ id: series.anchorId }, ...(data ?? [])]) ids.add(date.id)
      }
      for (const id of ids) {
        await fillFromWaitlist(db, id).catch((e) => console.error('[events waitlist fill]', { eventId: id, e }))
      }
    } catch (e) {
      console.error('[events waitlist fill]', { eventId, e })
    }
  }
  try {
    after(run)
  } catch {
    // No request scope (a script or a test): run it now.
    void run()
  }
}
