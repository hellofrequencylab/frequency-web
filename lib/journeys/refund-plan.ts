// THE REFUND PLAN on a sold Journey (owner 2026-12-15: "Set up best practice refund plan"), JRN-049.
//
// LIVE-395 let a host write their own refund promise (lib/journeys/guarantee.ts) and rendered NOTHING when
// they had not, so most sold Journeys said nothing at the moment of paying. Now every sold Journey states a
// plan, in this order:
//   1. The host's own sentence, when they wrote one. Theirs always wins.
//   2. The Business of Community 101 keeps its dated line (BOC_REFUND_LINE, owner card 2026-12-11).
//   3. A live Journey (a Circle Meetup or Weekend Gathering on the plan): full refund through the end of
//      Week 2. Two sessions is enough to know, and it is the rule Maven uses for courses of four weeks or more.
//   4. A self-paced Journey: full refund within 14 days of buying, the common floor for online courses
//      (Kajabi and Teachable guides suggest 14 to 30 days; the shorter window fits short programs).
// A free Journey has no refund line. Refunds are issued by the host from Stripe; a full refund already
// takes the seat back (revokeJourneyByOrder, lib/commerce/journey-fulfilment.ts).
//
// PURE: safe from Server Components, client code and vitest.

import { normalizeJourneyMeeting, touchpointIsEmpty } from '@/lib/journeys/meeting'

export const LIVE_REFUND_LINE = 'Full refund through the end of Week 2, no questions asked. Just ask the host.'
export const SELF_PACED_REFUND_LINE = 'Full refund within 14 days of buying, no questions asked. Just ask the host.'

/** Does this Journey meet live (a Circle Meetup or a Weekend Gathering)? */
function meetsLive(meeting: unknown): boolean {
  const m = normalizeJourneyMeeting(meeting)
  return !touchpointIsEmpty(m) || (!!m.gathering && !touchpointIsEmpty(m.gathering))
}

/** The refund line a buyer reads, or '' when there is none (a free Journey). */
export function journeyRefundLine(input: {
  /** The host's own promise (readJourneyGuarantee), '' when unwritten. */
  guarantee: string
  /** Whether the Journey is sold at all. */
  sold: boolean
  meeting: unknown
  /** A fixed line for a house course that carries its own dates (BOC_REFUND_LINE). */
  houseLine?: string | null
}): string {
  if (input.guarantee) return input.guarantee
  if (!input.sold) return ''
  if (input.houseLine) return input.houseLine
  return meetsLive(input.meeting) ? LIVE_REFUND_LINE : SELF_PACED_REFUND_LINE
}
