// TELL YOUR PEOPLE, THE RULES (EMAIL-144 events, EMAIL-145 products; design screens S3, S3c). Pure and client-safe.
// When a Space's event or product is live, the host gets one sheet that drafts a short note, picks a good time to email it, and offers the same words as a
// post on their page. These are the choices that sheet makes before the host touches anything.

import { dayInZone, resolveZone, zonedWallClockToInstant } from '@/lib/time/zone'

/** The hour a "Tell your people" email goes out, in the Space's own zone. */
export const TELL_SEND_HOUR = 8
/** The soonest a scheduled email may go, so the host can still change their mind. */
export const TELL_MIN_LEAD_MS = 2 * 3_600_000
/** The latest an email may go before the event and still be useful. */
export const TELL_MIN_BEFORE_EVENT_MS = 12 * 3_600_000
/** When no morning fits, the email goes this soon (a short window to cancel). */
export const TELL_SOON_MS = 10 * 60_000
/** How many mornings ahead to look for a slot. */
const LOOKAHEAD_DAYS = 7

/**
 * When the email should go: the first 8 AM (Space time) that is at least 2 hours away and at least 12 hours
 * before the event. When no morning in the next week fits (the event is soon), in 10 minutes. Null when the
 * event has already started. A product has no event (`eventStart` null): the first 8 AM at least 2 hours away. Pure.
 */
export function tellPeopleSendAt(now: Date, eventStart: Date | null, timeZone: string | null | undefined): Date | null {
  if (eventStart && eventStart.getTime() <= now.getTime()) return null
  const tz = resolveZone(timeZone)
  const [y, m, d] = dayInZone(now, tz).split('-').map(Number)
  for (let i = 0; i <= LOOKAHEAD_DAYS; i++) {
    const day = new Date(Date.UTC(y, m - 1, d + i))
    const at = zonedWallClockToInstant(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), TELL_SEND_HOUR, 0, 0, tz)
    if (at.getTime() - now.getTime() < TELL_MIN_LEAD_MS) continue
    if (eventStart && eventStart.getTime() - at.getTime() < TELL_MIN_BEFORE_EVENT_MS) break
    // A morning more than halfway to the event is still fine; the first fitting one wins.
    return at
  }
  const soon = new Date(now.getTime() + TELL_SOON_MS)
  return !eventStart || soon.getTime() < eventStart.getTime() ? soon : null
}

/** "Thursday, 8:00 AM" in the Space's zone, or "in a few minutes" for a soon send. Pure. */
export function tellPeopleSendLabel(at: Date, now: Date, timeZone: string | null | undefined): string {
  if (at.getTime() - now.getTime() <= TELL_SOON_MS + 60_000) return 'in a few minutes'
  const tz = resolveZone(timeZone)
  const sameDay = dayInZone(at, tz) === dayInZone(now, tz)
  const day = sameDay ? 'Today' : at.toLocaleDateString('en-US', { weekday: 'long', timeZone: tz })
  const time = at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: tz })
  return `${day}, ${time}`
}

/** The short day word for the button ("Thursday", "today", "in a few minutes"). Pure. */
export function tellPeopleButtonWhen(at: Date, now: Date, timeZone: string | null | undefined): string {
  if (at.getTime() - now.getTime() <= TELL_SOON_MS + 60_000) return 'in a few minutes'
  const tz = resolveZone(timeZone)
  if (dayInZone(at, tz) === dayInZone(now, tz)) return 'for today'
  return `for ${at.toLocaleDateString('en-US', { weekday: 'long', timeZone: tz })}`
}

export interface TellDraftInput {
  title: string
  /** The event's own when-line, already formatted ("Sunday, Jan 3, 10:00 AM"). */
  when: string
  place: string | null
  url: string
  seatsLeft: number | null
}

/** The first draft of the note: a subject and a few plain lines. No sample names, no em dashes. Pure. */
export function tellPeopleDraft(input: TellDraftInput): { subject: string; body: string } {
  const title = input.title.trim() || 'our next gathering'
  const seats = input.seatsLeft !== null && input.seatsLeft > 0 && input.seatsLeft <= 20
    ? ` ${input.seatsLeft === 1 ? 'One seat' : `${input.seatsLeft} seats`} left.`
    : ''
  const where = input.place?.trim() ? ` at ${input.place.trim()}` : ''
  const body = [
    `${title} is on, ${input.when}${where}.${seats}`,
    'We would love to see you there.',
    `Save your spot: ${input.url}`,
  ].join('\n\n')
  return { subject: `Join us: ${title}`.slice(0, 150), body }
}

/** The first draft for a new product (screen S3c): "Something new on the shelf". No em dashes. Pure. */
export function tellPeopleProductDraft(input: { title: string; price: string | null; url: string }): { subject: string; body: string } {
  const title = input.title.trim() || 'Something new'
  const price = input.price?.trim()
  const body = [
    price ? `${title} is here, and it is ${price}.` : `${title} is here.`,
    `Take a look: ${input.url}`,
  ].join('\n\n')
  return { subject: 'Something new on the shelf', body }
}

/** What the Tell your people sheet opens with (lib/spaces/tell-people.ts builds it on the server). */
export interface TellPeoplePlan {
  spaceId: string
  spaceSlug: string
  /** What went live: an event (S3) or a product (S3c). Picks the sheet's heading. */
  kind: 'event' | 'product'
  /** The event or product id; the sheet remembers per item and device that it was shown. */
  itemId: string
  url: string
  count: number
  /** When the email goes (ISO). */
  sendAt: string | null
  sendLabel: string
  buttonWhen: string
  subject: string
  body: string
  /** Vera may write the first note (EMAIL-149, EMAIL_VERA_COMPOSE_ENABLED). The plain note shows meanwhile. */
  vera?: boolean
}
