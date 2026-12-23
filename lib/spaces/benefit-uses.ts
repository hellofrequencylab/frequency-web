import 'server-only'
import { holdBenefitUse as hold, releaseBenefitUse as release, type HoldRow } from '@/lib/spaces/benefits-store'

// COUNTING A CAPPED BENEFIT ("1 use a month"). One purchase, or one free claim, is one use, whatever the
// ticket quantity. This file only takes and gives back HOLDS, before any money moves. The ticket itself (or
// the guest-list row of a free claim) turns a hold into a use, or gives it back on an abandoned checkout, a
// refund or a given-up place, in the same transaction that changes it: migration 20270404060000. So a
// repeated payment event cannot count twice, and nothing here runs in the payment webhook.

/** A checkout session lives 30 minutes. The hold outlives it, so a payment made in the last minute still
 *  has its use when the payment event arrives. An expired session gives the hold back sooner. */
const CHECKOUT_HOLD_MINUTES = 60
/** A free claim is written to the guest list straight after the hold. */
const CLAIM_HOLD_MINUTES = 10

/** The capped benefit a price was worked out with. */
export interface BenefitUse {
  benefitId: string
  memberProfileId: string
  /** The bucket the price was checked against (periodKeyFor), so the check and the count agree. */
  periodKey: string
  amountCents: number
}

export type HoldResult = { ok: true } | { ok: false; error: string }

export const BENEFIT_SPENT = 'Your member benefit has been used up for now. Reload the page to see today’s price.'
export const BENEFIT_HELD =
  'Your member benefit is being used in another checkout. Finish that one, or wait an hour and try again.'
const BENEFIT_UNREADABLE = 'Could not check your member benefit. Please try again.'

const TICKET = 'ticket:'
const ticketKey = (sessionId: string) => `${TICKET}${sessionId}`

const refusal = (row: HoldRow): HoldResult => ({
  ok: false,
  error: row.reason === 'held' ? BENEFIT_HELD : row.reason === 'used' || row.reason === 'gone' ? BENEFIT_SPENT : BENEFIT_UNREADABLE,
})

/**
 * Hold one use for a checkout session, before its link is handed out.
 *
 * When the only thing in the way is the member's OWN earlier checkout (they closed the tab and came back),
 * that checkout is closed first through `closeSession`. Its hold is given back only when `closeSession`
 * says the old session can no longer be paid, so the two can never both be paid at the member price.
 */
export async function holdUseForSession(
  use: BenefitUse,
  sessionId: string,
  closeSession: (sessionId: string) => Promise<boolean>,
): Promise<HoldResult> {
  let row = await hold(use, ticketKey(sessionId), CHECKOUT_HOLD_MINUTES)
  if (row.reason === 'held') {
    for (const key of row.blocking ?? []) {
      if (!key.startsWith(TICKET) || !(await closeSession(key.slice(TICKET.length)))) continue
      await release(key)
      row = await hold(use, ticketKey(sessionId), CHECKOUT_HOLD_MINUTES)
      if (row.reserved || row.reason !== 'held') break
    }
  }
  return row.reserved ? { ok: true } : refusal(row)
}

export const releaseUseForSession = (sessionId: string) => release(ticketKey(sessionId))

/** Hold one use for a free claim, just before the member's place is written to the guest list. */
export async function holdUseForClaim(use: BenefitUse, eventId: string): Promise<HoldResult> {
  const row = await hold(use, `claim:${eventId}:${use.memberProfileId}`, CLAIM_HOLD_MINUTES)
  return row.reserved ? { ok: true } : refusal(row)
}
