// "REMIND ME" ON A LISTING (LIVE-3546, owner card 2026-12-11 "Add a free Remind me button").
//
// A listing Frequency put up for an organizer who has not claimed it takes no RSVP (LIVE-3252, owner
// 2026-12-08), so before this a visitor's only step was a link off site. Now they can ask for one
// reminder. It is not a seat and says nothing for the organizer: one email, about a day before, that
// links back to the event page. Queued at the time of asking on the durable email outbox (runAfter),
// once per address and event (dedupeKey), so it needs no table of its own.

const HOUR_MS = 60 * 60 * 1000

/** How long before the start the reminder goes out. */
export const LISTING_REMINDER_LEAD_MS = 24 * HOUR_MS
/** Too close to the start to be worth a reminder: the visitor is already looking at it. */
export const LISTING_REMINDER_MIN_LEAD_MS = 3 * HOUR_MS

/**
 * When the reminder should send, or null when the event starts too soon (or has passed) for one.
 * A day before the start, or right away when the event is less than a day out. Pure.
 */
export function listingReminderSendAt(startMs: number, nowMs: number): Date | null {
  if (!Number.isFinite(startMs) || startMs - nowMs < LISTING_REMINDER_MIN_LEAD_MS) return null
  return new Date(Math.max(nowMs, startMs - LISTING_REMINDER_LEAD_MS))
}

/** One reminder per address per event, however many times the button is pressed. Pure. */
export function listingReminderDedupeKey(eventId: string, email: string): string {
  return `listing-remind:${eventId}:${email.trim().toLowerCase()}`
}
