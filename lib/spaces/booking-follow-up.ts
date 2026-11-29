// THE FOLLOW-UP AFTER A SESSION, the pure half (BOOK-020). Nothing used to happen once a booked session ended.
// Now one email goes out a couple of hours later: thanks, a link that books the same service again, and a review
// ask. The owner can switch it off or add a line of their own (stored on the Space's `preferences`, so no
// migration). The send itself is lib/spaces/booking-notify.ts (runBookingFollowUp), inside the lifecycle caps.
//
// PURE and client-safe: the settings form and the handler read the same rules.

/** How long after the session ends the follow-up goes out. */
export const FOLLOW_UP_DELAY_MS = 2 * 60 * 60 * 1000
/** A follow-up that could not go out within this long of the session's end is dropped, never sent late. */
export const FOLLOW_UP_STALE_MS = 3 * 24 * 60 * 60 * 1000
/** The longest note an owner can add. */
export const FOLLOW_UP_NOTE_MAX = 400

/** The key on `spaces.preferences`. */
const FOLLOW_UP_PREF_KEY = 'bookingFollowUp'

export interface BookingFollowUpSettings {
  /** On unless the owner switched it off. */
  enabled: boolean
  /** The owner's own line, shown above the buttons. Empty when they wrote none. */
  note: string
}

/** Tidy an owner's note: one paragraph, trimmed, capped. Total. */
export function cleanFollowUpNote(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  return raw.replace(/\s+/g, ' ').trim().slice(0, FOLLOW_UP_NOTE_MAX)
}

/** Read the settings off a Space's preferences. Anything unreadable is the default: on, no note. Total. */
export function readFollowUpSettings(preferences: unknown): BookingFollowUpSettings {
  const p = preferences && typeof preferences === 'object' ? (preferences as Record<string, unknown>)[FOLLOW_UP_PREF_KEY] : null
  const s = p && typeof p === 'object' ? (p as Record<string, unknown>) : {}
  return { enabled: s.enabled !== false, note: cleanFollowUpNote(s.note) }
}

/** The preferences patch that saves the settings (this key only, so nothing else on the blob is touched). */
export function followUpPreferencesPatch(input: { enabled: boolean; note: unknown }): Record<string, unknown> {
  return { [FOLLOW_UP_PREF_KEY]: { enabled: input.enabled === true, note: cleanFollowUpNote(input.note) } }
}

/** When the follow-up job should run, or null when the end time is unreadable. */
export function followUpRunAt(endsAt: string): Date | null {
  const end = Date.parse(endsAt)
  return Number.isFinite(end) ? new Date(end + FOLLOW_UP_DELAY_MS) : null
}

type FollowUpSkip = 'not_confirmed' | 'not_over' | 'stale' | 'off' | 'no_show'

/** Should this booking get its follow-up now? Null means send. Total. */
export function followUpSkipReason(input: {
  status: string
  endsAt: string
  enabled: boolean
  noShow: boolean
  now?: number
}): FollowUpSkip | null {
  const now = input.now ?? Date.now()
  const end = Date.parse(input.endsAt)
  // A cancelled booking, or one replaced by a reschedule, has no session to thank anyone for.
  if (input.status !== 'confirmed') return 'not_confirmed'
  if (!Number.isFinite(end) || end > now) return 'not_over'
  if (now - end > FOLLOW_UP_STALE_MS) return 'stale'
  if (!input.enabled) return 'off'
  if (input.noShow) return 'no_show'
  return null
}

/** The book-again link: the same Book page, opened on the same service (BOOK-013). */
export function bookAgainUrl(bookUrl: string, serviceTypeId: string | null | undefined): string {
  if (!serviceTypeId) return bookUrl
  return `${bookUrl}${bookUrl.includes('?') ? '&' : '?'}service=${encodeURIComponent(serviceTypeId)}`
}
