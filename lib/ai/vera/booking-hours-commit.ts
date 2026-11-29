// VERA'S BOOKING HOURS, the save (BOOK-021). Runs when an owner taps the confirm card for a set_booking_hours
// proposal. The proposal is checked again against the same grammar (./booking-hours.ts), and the write is the
// Availability page's OWN guarded actions, setSpaceAvailability and setSpaceSchedule, which re-resolve the Space
// and re-check that the caller may edit it. So a tap is the same write the forms make, and a crafted request
// gets no further than the forms would let it.
//
// authz-delegated: every write here goes through setSpaceAvailability / setSpaceSchedule (lib/spaces/booking.ts),
// which gate on the caller's own session (canEditProfile + the availability function). No service-role client.

import { getSpaceBySlug } from '@/lib/spaces/store'
import { getSpaceSchedule, listSpaceAvailability, resolveBookingZone, setSpaceAvailability, setSpaceSchedule } from '@/lib/spaces/booking'
import { isError } from '@/lib/action-result'
import { veraBookingHours } from './booking-hours'

type Result = { ok: boolean; error?: string; message?: string }

const BY_HAND = 'Those hours can only be set by hand on your Availability page.'

/** Save checked booking hours for the Space named by `slug`, as the signed-in caller. */
export async function commitBookingHours(slug: string, hours: unknown, sessionMinutes: unknown, noticeHours: unknown): Promise<Result> {
  const checked = veraBookingHours(hours, sessionMinutes, noticeHours)
  if (!checked) return { ok: false, error: BY_HAND }
  // The lookup only names the Space: the two actions below decide whether this caller may edit it.
  const space = await getSpaceBySlug(slug)
  if (!space || space.status !== 'active') return { ok: false, error: 'That Space was not found.' }

  // The zone the hours are in: the one the booking setup already uses, else the Space's own (BOOK-001:
  // never a guessed or unreadable zone).
  const [schedule, existing] = await Promise.all([getSpaceSchedule(space.id), listSpaceAvailability(space.id)])
  const timezone = resolveBookingZone(schedule.settings.timezone ?? existing[0]?.timezone ?? null, space.timeZone)

  const saved = await setSpaceAvailability(
    space.id,
    checked.windows.map((w) => ({ weekday: w.weekday, startMinute: w.startMinute, endMinute: w.endMinute, slotMinutes: checked.sessionMinutes, timezone })),
  )
  if (isError(saved)) return { ok: false, error: saved.error }

  const where = `/spaces/${space.slug}/settings/offerings#availability`
  if (checked.noticeHours !== null) {
    // The scheduling rules save replaces the whole rule set, so everything else is handed back as it was.
    const rules = await setSpaceSchedule(space.id, {
      timezone,
      bufferBeforeMinutes: schedule.settings.bufferBeforeMinutes,
      bufferAfterMinutes: schedule.settings.bufferAfterMinutes,
      bookingWindowDays: schedule.settings.bookingWindowDays,
      minNoticeMinutes: checked.noticeHours * 60,
      overrides: schedule.overrides,
    })
    if (isError(rules)) return { ok: true, message: `Your hours are saved, but the minimum notice was not: ${rules.error} Set it at ${where}.` }
  }
  return { ok: true, message: `Done. Your booking hours are saved. You can change them any time at ${where}.` }
}
