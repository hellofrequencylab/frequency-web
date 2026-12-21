import 'server-only'

// THE RESERVATION EMAIL, THE SENDING (LIVE-4602). One email when a reservation is saved: you are in, here is
// your link, and here is what happens on the day seats open. A reservation allows this email and one more
// on the day seats open, and nothing else. The words are lib/fifth-seat/reservation-email.ts. This file
// makes sure one person gets them once.
//
// ONCE, EVER. The outbox key is built from the holder's id and nothing else, and the outbox keeps one job
// per key: a second job with the same key is refused by a unique index and comes back as `enqueued: false`
// (lib/queue/outbox.ts `enqueue`). So a double tap sends one email, and letting a seat go and reserving
// again sends none. The key is spent when the first job is queued, not when it is delivered: reserving
// again does not resend a note that bounced.
//
// WHEN is decided by the caller. lib/fifth-seat/reserve-flow.ts calls this only when a seat was made or
// brought back, with the address from the holder's own session, and a failure here never undoes the seat.
// So a queue error is left to throw: the caller catches it, logs it, and the seat stands.
//
// THE LANE is transactional: the person is waiting for it, so it never queues behind a list send.

import { enqueueEmail } from '@/lib/email'
import { buildReservationEmail } from './reservation-email'

export interface ReservationEmailInput {
  /** The holder. One email per person, ever: the dedupe key is built from this. */
  profileId: string
  /** The address the holder signed in with, from their session. */
  to: string
  /** Their display name. */
  name: string
  /** Their personal link, absolute. */
  inviteUrl: string
  /** False while reservations are closed and the holder is not staff: the link works from opening day. */
  inviteLive: boolean
  /** The display name of the person who invited them, or null. */
  inviterName: string | null
}

/** Queue the confirmation. `queued` is false when this person was already sent one, or has no address. */
export async function sendReservationEmail(input: ReservationEmailInput): Promise<{ queued: boolean }> {
  const to = input.to.trim()
  if (!to) return { queued: false }
  // A blank id would give every such person the same key, and the first of them would block the rest.
  if (!input.profileId) throw new Error('the reservation email needs the holder it is for')
  const { enqueued } = await enqueueEmail(
    { to, ...buildReservationEmail(input) },
    { lane: 'transactional', dedupeKey: `fifth-seat-reserved:${input.profileId}` },
  )
  return { queued: enqueued }
}
