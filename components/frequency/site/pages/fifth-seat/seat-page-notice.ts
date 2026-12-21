// What the Fifth Seat page says after one of its two buttons could not finish (LIVE-4600).
//
// The buttons answer by sending the person back to the page, so the page works with JavaScript off.
// The address carries a short code and never a sentence: nothing a stranger types into the address bar
// can put words on the page. The page turns a code it knows into one plain line and ignores the rest.

import { FIFTH_SEAT_PATH } from '@/lib/fifth-seat/core'

/** `retry`: the seat could not be saved. `slow`: too many taps in a short time. `kept`: the seat could not be let go. */
const SEAT_NOTICES = ['retry', 'slow', 'kept'] as const
export type SeatNotice = (typeof SEAT_NOTICES)[number]

/** The notice named on the address, or null when there is none or it is not one of ours. */
export function seatNoticeFrom(value: string | null | undefined): SeatNotice | null {
  return SEAT_NOTICES.find((code) => code === value) ?? null
}

/** The page's own address: the personal link's code when there is one, and a notice when there is one. */
export function seatPagePath(input: { by: string | null; notice?: SeatNotice }): string {
  const query = new URLSearchParams()
  if (input.by) query.set('by', input.by)
  if (input.notice) query.set('notice', input.notice)
  const text = query.toString()
  return text ? `${FIFTH_SEAT_PATH}?${text}` : FIFTH_SEAT_PATH
}
