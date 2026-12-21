import 'server-only'

// SIT NEXT TO ME LINKS (LIVE-4601).
//
// A personal link is /fifth-seat?by=<code>. The code is the holder's seat id in base64url: opaque, carrying
// no handle and nothing to guess. A link earns its holder nothing: it never sets the member referral cookie,
// and nothing on this path awards Zaps, points or prizes. The code is the only thing on the link: no campaign
// tag and no tracking parameter rides beside it.
//
// The code is read strictly. A browser can put anything after `?by=`, and whatever comes out of this file
// goes into a lookup on a uuid column, so only the exact 22 characters this file would write for a seat are
// a code. Everything else is no invitation, decided here, before any read.

import { SITE_URL } from '@/lib/site'
import { FIFTH_SEAT_PATH, holdsSeat } from './core'
import { getSeatById, loadSeatPeople, type SeatPerson } from './reservations'

export interface ResolvedInvite {
  /** The code in its one spelling, safe to put back on a URL. */
  code: string
  seatId: string
  /** The holder of the link. */
  inviterId: string
  inviter: SeatPerson
}

/** A seat id as the database writes it: 32 hex digits in five groups. */
const SEAT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** A code is the 16 bytes of a seat id in base64url with no padding: exactly 22 characters of that alphabet. */
const CODE = /^[A-Za-z0-9_-]{22}$/

/** The code a personal link carries for this seat. */
export function inviteCodeFor(seatId: string): string {
  // The database makes every seat id, so this branch is not expected to run. If it ever does, the link
  // names nobody rather than taking the page down, and the log says so: a link that quietly invites
  // nobody is a fault someone should see.
  if (!SEAT_ID.test(seatId)) {
    console.error('[fifth-seat] no invite code: the seat id is not a UUID')
    return ''
  }
  return Buffer.from(seatId.replace(/-/g, ''), 'hex').toString('base64url')
}

/** The seat id inside a code, or null when the code is not one of ours. */
export function seatIdFromInviteCode(code: string | null | undefined): string | null {
  if (typeof code !== 'string' || !CODE.test(code)) return null
  const bytes = Buffer.from(code, 'base64url')
  // One seat, one spelling. 22 characters hold four more bits than a seat id needs, so several strings
  // decode to the same 16 bytes. Only the one this file writes is a code: write the bytes back and compare.
  if (bytes.length !== 16 || bytes.toString('base64url') !== code) return null
  const hex = bytes.toString('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/** The in-app path of a personal link. */
export function invitePathFor(seatId: string): string {
  return `${FIFTH_SEAT_PATH}?by=${inviteCodeFor(seatId)}`
}

/** The absolute link a holder shares. */
export function inviteUrlFor(seatId: string): string {
  return `${SITE_URL}${invitePathFor(seatId)}`
}

/**
 * Whose link is this? Null unless the code names a seat that holds a place in line and whose holder may be
 * named: a released seat invites nobody, and neither does a holder whose account is gone or suspended.
 *
 * A code that is malformed or names no seat is simply no invitation. A read that fails is different, and it
 * is left to throw on purpose: answering "no invitation" for a failed read would save the reservation with
 * no inviter, and the inviter is written once and never rewritten.
 */
export async function resolveInvite(code: string | null | undefined): Promise<ResolvedInvite | null> {
  const seatId = seatIdFromInviteCode(code)
  if (!seatId) return null
  const seat = await getSeatById(seatId)
  if (!seat || !holdsSeat(seat.status)) return null
  const inviter = (await loadSeatPeople([seat.profileId])).get(seat.profileId)
  if (!inviter || inviter.suspended) return null
  return { code: inviteCodeFor(seatId), seatId, inviterId: seat.profileId, inviter }
}
