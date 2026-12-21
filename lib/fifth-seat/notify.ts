import 'server-only'

// THE RESERVATION EMAIL (seam: package FS-06 fills this file in; the signature is the contract).
//
// One email when a reservation is saved: you are in, here is your link, and here is what happens on the day
// seats open. A reservation allows this email and one more on the day seats open, and nothing else.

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

/** Queue the confirmation. `queued` is false when this person was already sent one. */
export async function sendReservationEmail(input: ReservationEmailInput): Promise<{ queued: boolean }> {
  void input
  return { queued: false }
}
