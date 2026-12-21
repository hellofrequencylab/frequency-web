'use server'

// The two buttons on the Fifth Seat page (LIVE-4600): reserve a seat, and let it go.
//
// Both are thin. Who is asking, whether the page is open to them and what a reservation writes are all
// decided in lib/fifth-seat/reserve-flow.ts, from the session. Neither action takes an id, a name or an
// email address: the only thing the browser sends is the code of the personal link the page was opened
// on, and that is passed through as it arrived.
//
// Each action ends by sending the person back to the page, which then renders what is true on the
// server. That is what lets both buttons work with JavaScript off, and it means there is no second copy
// of the page's state in the browser to drift from the record.

import { headers } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { getCachedUser } from '@/lib/auth'
import { rateLimitOk } from '@/lib/rate-limit'
import { releaseForViewer, reserveForViewer } from '@/lib/fifth-seat/reserve-flow'
import { seatPagePath } from '@/components/frequency/site/pages/fifth-seat/seat-page-notice'

/** The personal link's code as the form sent it, or null when the page was opened without one. */
function codeFrom(formData: FormData): string | null {
  const value = formData.get('by')
  return typeof value === 'string' && value !== '' ? value : null
}

/**
 * Is this tap within the limit? A signed-in tap is counted per person, never per network address:
 * people reserve together, in one room, on one connection, and a shared limit would turn most of them
 * away. Only a signed-out tap, which writes nothing, falls back to the address.
 */
async function withinLimit(bucket: string): Promise<boolean> {
  const user = await getCachedUser()
  if (user) return rateLimitOk(bucket, `person:${user.id}`, 6, '10 m')
  const incoming = await headers()
  const address = incoming.get('x-forwarded-for')?.split(',')[0]?.trim() || incoming.get('x-real-ip') || 'unknown'
  return rateLimitOk(bucket, `address:${address}`, 30, '10 m')
}

// authz-ok: takes no id. reserveForViewer resolves the person from the session and can only write that person's own seat; the one input is the personal link's code.
export async function reserveSeatAction(formData: FormData): Promise<void> {
  const by = codeFrom(formData)
  if (!(await withinLimit('fifth_seat_reserve'))) redirect(seatPagePath({ by, notice: 'slow' }))

  const outcome = await reserveForViewer({ by })
  if (outcome.status === 'signed_out') redirect(outcome.joinHref)
  // Closed for this person: answer exactly as the page does, as if it were not there.
  if (outcome.status === 'closed') notFound()
  if (outcome.status === 'unavailable') redirect(seatPagePath({ by, notice: 'retry' }))

  // They hold a seat (new, or the one they already had). Send them to the page without the code they
  // arrived on: from here the page shows their own link, and the address bar must not keep someone
  // else's for them to copy by mistake.
  redirect(seatPagePath({ by: null }))
}

// authz-ok: takes no id. releaseForViewer resolves the person from the session and lets go of that person's own seat only; the code is used for the address to come back to and nothing else.
export async function releaseSeatAction(formData: FormData): Promise<void> {
  const by = codeFrom(formData)
  if (!(await withinLimit('fifth_seat_release'))) redirect(seatPagePath({ by, notice: 'slow' }))

  const { released } = await releaseForViewer()
  redirect(seatPagePath({ by, notice: released ? undefined : 'kept' }))
}
