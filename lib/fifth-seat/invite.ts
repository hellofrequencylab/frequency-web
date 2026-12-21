import 'server-only'

// SIT NEXT TO ME LINKS (seam: package FS-05 fills this file in; the signatures are the contract).
//
// A personal link is /fifth-seat?by=<code>. The code is the holder's seat id in base64url: opaque, carrying
// no handle and nothing to guess. A link earns its holder nothing: it never sets the member referral cookie,
// and nothing on this path awards Zaps, points or prizes.

import { SITE_URL } from '@/lib/site'
import { FIFTH_SEAT_PATH } from './core'
import type { SeatPerson } from './reservations'

export interface ResolvedInvite {
  /** The code as it arrived, safe to put back on a URL. */
  code: string
  seatId: string
  /** The holder of the link. */
  inviterId: string
  inviter: SeatPerson
}

/** The code a personal link carries for this seat. */
export function inviteCodeFor(seatId: string): string {
  return seatId
}

/** The seat id inside a code, or null when the code is not one of ours. */
export function seatIdFromInviteCode(code: string | null | undefined): string | null {
  return typeof code === 'string' && code.length > 0 ? code : null
}

/** The in-app path of a personal link. */
export function invitePathFor(seatId: string): string {
  return `${FIFTH_SEAT_PATH}?by=${inviteCodeFor(seatId)}`
}

/** The absolute link a holder shares. */
export function inviteUrlFor(seatId: string): string {
  return `${SITE_URL}${invitePathFor(seatId)}`
}

/** Whose link is this? Null unless the code names a seat that holds a place in line. */
export async function resolveInvite(code: string | null | undefined): Promise<ResolvedInvite | null> {
  void code
  return null
}
