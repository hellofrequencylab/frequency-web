import 'server-only'
import { fireSpaceTrigger } from '@/lib/spaces/drip-enroll'
import { contactFromFollow } from '@/lib/crm/lead-capture'
import { envFlag } from '@/lib/env/string'
import { followNote } from '@/lib/spaces/follow-note'

// SPACE SIGNALS (EMAIL-131, Autopilot phase 0). The moments in a Space that an owner wants to follow up
// on, turned into Space automation triggers. Each helper is the ONE emitter for its trigger, called
// from the place the moment happens, after the person has landed in the Space CRM (the trigger's
// subject is a Space contact). Everything here is fire-safe: fireSpaceTrigger never throws, and a
// missing contact or Space is a quiet no-op, so a follow-up can never break the RSVP or booking that
// fired it. Consent is not decided here: an enrolled step still goes through the drip runner's send
// gate (transactional bar, suppression, caps, quiet hours, stop rules).

/** The merge-field facts a moment carries onto the enrollment. Blank values are dropped. Pure. */
export function signalContext(facts: Record<string, string | null | undefined>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [key, value] of Object.entries(facts)) {
    const v = typeof value === 'string' ? value.trim() : ''
    if (v) out[key] = v.slice(0, 200)
  }
  return out
}

/** A confirmed seat at an event this Space hosts. Only a 'going' seat counts: a maybe, a waitlist spot
 *  or a request the host has not approved is not a moment to follow up on yet. */
export async function signalSpaceRsvp(input: {
  spaceId: string | null
  contactId: string | null
  eventId?: string | null
  eventTitle?: string | null
}): Promise<void> {
  if (!input.spaceId || !input.contactId) return
  await fireSpaceTrigger(input.spaceId, 'rsvp.created', {
    contactId: input.contactId,
    // starts_at on events is a wall clock stored in UTC parts (ADR-1211), so it is not copied here as
    // an instant; a step that needs the date reads the event by id.
    context: signalContext({ event_name: input.eventTitle, event_id: input.eventId }),
  })
}

/** A confirmed booking on the Space's own booking page. A guest is named by the contact the booking
 *  just captured; a signed-in member by their profile (resolved to this Space's contact, if any). */
export async function signalSpaceBooking(input: {
  spaceId: string | null
  contactId?: string | null
  profileId?: string | null
  serviceName?: string | null
  startsAt?: string | null
}): Promise<void> {
  if (!input.spaceId || (!input.contactId && !input.profileId)) return
  await fireSpaceTrigger(input.spaceId, 'booking.created', {
    contactId: input.contactId ?? null,
    profileId: input.profileId ?? null,
    context: signalContext({ service_name: input.serviceName, booking_starts_at: input.startsAt }),
  })
}

/** A new follow (EMAIL-136). Behind SPACE_AUTOPILOT_ENABLED, the same switch that shows the follow note:
 *  with it off a follow stays what it always was (no contact, no email). With it on, the follower read the
 *  note before confirming, so they land in the Space CRM as subscribed, with that note as the permission
 *  record, and the Space's space.followed rules run (its Autopilot welcome). Never the owner's own follow. */
export async function signalSpaceFollow(input: {
  spaceId: string | null
  profileId: string | null
  spaceName: string | null
}): Promise<void> {
  if (!input.spaceId || !input.profileId || !envFlag('SPACE_AUTOPILOT_ENABLED')) return
  const contactId = await contactFromFollow({
    spaceId: input.spaceId,
    profileId: input.profileId,
    wording: followNote(input.spaceName ?? ''),
  })
  if (!contactId) return
  await fireSpaceTrigger(input.spaceId, 'space.followed', { contactId })
}
