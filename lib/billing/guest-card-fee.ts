// GUEST COVERS THE CARD FEE, BEYOND TICKETS (LIVE-2472, ADR-1978 item 6, owner ruling 2026-11-19:
// the seller's choice, unticked by default).
//
// One Space-wide opt-in, kept in spaces.preferences under GUEST_CARD_FEE_PREF. When it is on AND the
// card fee is passing through to sellers (./card-fee.ts), the shop, Space membership and donation
// checkouts each add guestCoversCardFeeCents(price) as its own "Card processing" line, so the buyer
// sees it before paying and the seller keeps the price. Off, or before the pass-through date, every
// checkout prices exactly as it did.
//
// TWO RULES THE THREE CHECKOUTS SHARE:
// 1. The stored sale amount is what the buyer paid (price + the line). Every later reader already
//    works the card fee from the amount and the sale's time, so no money table needs a new column.
// 2. The line must be seen before paying. Membership and donation sessions carrying it open on
//    Stripe's hosted page, which lists it. The shop stays on the on-page form, which lists every
//    line and the session total above Pay when there is more than one (SCAN-1461).
//
// Tickets are not here. A ticket does it with an all-in price (LIVE-2450), nothing added at checkout.

import { cardFeePassesThrough } from './card-fee'

/** The spaces.preferences key. `true` is on; anything else, or no key, is off. */
export const GUEST_CARD_FEE_PREF = 'guestCoversCardFee'

/** The name of the added line on the checkout page and the receipt. */
export const GUEST_CARD_FEE_LINE = 'Card processing'

/** Session and subscription metadata key carrying the added cents, for support and receipts. */
export const GUEST_CARD_FEE_META = 'guest_card_fee_cents'

/** Has this Space turned the option on? Reads the stored preferences value, strictly. */
export function guestCoversCardFeePref(preferences: unknown): boolean {
  return !!preferences && typeof preferences === 'object' && (preferences as Record<string, unknown>)[GUEST_CARD_FEE_PREF] === true
}

/** Does a checkout starting now add the line for this Space? On only when the Space opted in AND the
 *  card fee is passing through to sellers; before that date the seller pays no card fee to cover. */
export function guestCardFeeApplies(preferences: unknown, at: Date = new Date()): boolean {
  return guestCoversCardFeePref(preferences) && cardFeePassesThrough(at)
}
