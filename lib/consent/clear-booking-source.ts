'use server'

import { cookies } from 'next/headers'
import { BOOKING_TOUCH } from '@/lib/qr/booking-touch'
import { BOOKING_RESET } from '@/lib/consent/cookie-consent'

// Only the current browser's two cookies. The browser cannot clear an HttpOnly receipt.
export async function clearBookingSource() {
  const jar = await cookies()
  jar.delete(BOOKING_TOUCH)
  jar.delete(BOOKING_RESET)
}
