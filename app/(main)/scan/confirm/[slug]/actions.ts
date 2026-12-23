'use server'

// The answer to "Check in?" and "Count this stop?" (lib/qr/scan-ask.ts). Only the slug comes from the
// screen; who is asking, which event and which Hunts are all read again here.

import { getMyProfileId } from '@/lib/auth'
import { checkInEvent, setRsvpStatus } from '@/app/(main)/events/actions'
import { isRsvpClosed } from '@/lib/events/rsvp-gate'
import type { CheckInFailReason } from '@/app/(main)/events/actions'
import { log, briefError } from '@/lib/log'
import { huntsToAskAbout, onwardPath, readScanAsk, recordMemberScan } from '@/lib/qr/scan-ask'

/** The reason the door could not do what the member agreed to, or null when both the RSVP and the
 *  check-in went through: checkInEvent's own `CheckInFailReason` values plus two of the door's. Rides to
 *  the event page as `?door=`, where app/(main)/events/[slug]/door-note.ts holds the sentence for each. */
type DoorOutcome = CheckInFailReason | 'rsvp_refused' | 'failed'

/** Do what the member just agreed to and say where to go next. */
export async function confirmScan(slug: string, medium: string | null): Promise<{ to: string }> {
  const onward = onwardPath(String(slug), medium)
  const profileId = await getMyProfileId()
  if (!profileId) return { to: '/sign-in?next=' + encodeURIComponent('/q/' + encodeURIComponent(String(slug))) }
  const ask = await readScanAsk(String(slug), profileId)
  if (!ask) return { to: onward }
  if (ask.kind === 'hunt') {
    await recordMemberScan(ask.codeId, profileId).catch((err) => log.warn('qr.hunt.record_failed', { codeId: ask.codeId, error: briefError(err) }))
    return { to: onward }
  }
  // An event code can be a Hunt stop too. The screen named both, so one yes covers both.
  if ((await huntsToAskAbout(ask.codeId, profileId)).length) {
    await recordMemberScan(ask.codeId, profileId).catch((err) => log.warn('qr.hunt.record_failed', { codeId: ask.codeId, error: briefError(err) }))
  }
  // Ensure a 'going' RSVP, then run the verified-practice check-in, both through the governed actions the
  // event page uses, so the door and the page enforce one rule (ADR-1176). setRsvpStatus is idempotent for
  // someone already going. A refused RSVP wins over the check-in reason that follows from it. A thrown
  // action is logged and never strands the member at the door.
  let door: DoorOutcome | null = null
  try {
    const rsvp = await setRsvpStatus(ask.eventId, 'going')
    // A closed gate is not the door's answer: check-in stays open past the end and says its own reason.
    if (rsvp && 'error' in rsvp && !isRsvpClosed(rsvp.error)) {
      door = 'rsvp_refused'
      log.warn('qr.door.rsvp_refused', { eventId: ask.eventId, error: rsvp.error })
    }
  } catch (err) {
    door = 'failed'
    log.warn('qr.door.rsvp_threw', { eventId: ask.eventId, error: briefError(err) })
  }
  try {
    const checkIn = await checkInEvent(ask.eventId)
    if (!checkIn.ok && !door) {
      door = checkIn.reason ?? 'unavailable'
      log.warn('qr.door.checkin_refused', { eventId: ask.eventId, reason: door })
    }
  } catch (err) {
    if (!door) door = 'failed'
    log.warn('qr.door.checkin_threw', { eventId: ask.eventId, error: briefError(err) })
  }
  return { to: door ? `/events/${ask.eventSlug}?door=${door}` : `/events/${ask.eventSlug}` }
}
