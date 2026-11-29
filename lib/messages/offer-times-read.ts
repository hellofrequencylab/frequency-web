import 'server-only'
import { getSpaceBookingTimezone, listBookableServices, listOpenSlots } from '@/lib/spaces/booking'
import { SITE_URL } from '@/lib/site'
import { offerTimesText } from './offer-times'

// OFFER OPEN TIMES, the read (BOOK-022). The Space's real open slots, through listOpenSlots: the same
// reader the Book page uses, with every scheduling rule applied (hours, notice, buffers, days off, the
// calendar, what is already booked). A Space that books by service offers its first service, the one
// the Book page lists first; the closing line links to that service's every open time.
//
// The CALLER proves the person may reply for this Space before calling (the conversation gate).

/** The block for a reply, or a plain reason there is nothing to offer. FAIL-SAFE: any miss is a reason. */
export async function readOfferTimes(space: { id: string; slug: string }): Promise<{ text: string } | { error: string }> {
  try {
    const services = await listBookableServices(space.id)
    const service = services[0] ?? null
    const [slots, timeZone] = await Promise.all([listOpenSlots(space.id, service?.id ?? null), getSpaceBookingTimezone(space.id)])
    const text = offerTimesText({
      slots,
      timeZone,
      bookUrl: `${SITE_URL}/spaces/${space.slug}/book`,
      serviceId: service?.id ?? null,
      serviceName: service?.name ?? null,
    })
    return text ? { text } : { error: 'There are no open times to offer. Check your hours on your Availability page.' }
  } catch {
    return { error: 'Could not read your open times. Try again in a moment.' }
  }
}
