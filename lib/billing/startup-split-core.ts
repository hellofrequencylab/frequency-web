// THE START-UP SPLIT, THE RULES (LIVE-3870, owner 2026-12-15). PURE: no Stripe, no database, no clock.
//
// Owner, 2026-12-15: "set up a 50-50 split for all payments that come in up to $5,000 for each Daniel and
// Emily. $10,000 total. This is gross receipts coming in. After $10,000, it stays in the account for the
// month. Emily's will connect when she connects her Stripe."
//
// THE RULE, one calendar month at a time (Pacific time, the month a payment arrived):
//
//   1. Every payment that counts (see countedCents) is taken in the order it arrived.
//   2. Its counted amount is split equally between the payees until each has been given the cap for the
//      month ($5,000 each, so $10,000 in all). A payment that crosses the cap is split only up to it.
//   3. Everything above the cap stays in the Frequency Stripe account.
//   4. An odd cent stays in the account too, so the two halves are always exactly equal.
//
// The result is a TARGET per payment per payee. lib/billing/startup-split.ts compares it with what each
// payee already holds from that payment (their transfers less reversals) and moves only the difference.
// So a refund in the same month lowers the payment's counted amount, the month is re-run, and a later
// payment may take up the room the refund freed: the ledger is always the rule applied to what is true now.

type SplitBasis = 'after_fees' | 'before_fees'
type SplitScope = 'all_kept' | 'plans_only'

export interface SplitPayee {
  key: 'daniel' | 'emily'
  profileId: string
  name: string
  /** false: the share is recorded on the ledger and stays in the Frequency account (no transfer). */
  paysOut: boolean
}

export const STARTUP_SPLIT = {
  /** Payments that arrived before this instant never count. Dec 14 2026, 00:00 Pacific. */
  startsAtMs: Date.parse('2026-12-14T08:00:00Z'),
  capPerPayeeCents: 500_000,
  basis: 'after_fees' as SplitBasis,
  scope: 'all_kept' as SplitScope,
  payees: [
    { key: 'daniel', profileId: 'c1d40f58-318b-4c7b-a331-21788d632fc9', name: 'Daniel Tyack', paysOut: true },
    { key: 'emily', profileId: 'fe736a9c-c592-440f-b5a0-2e729ac2986e', name: 'Emily Rajcic', paysOut: true },
  ] as SplitPayee[],
  /** Stripe metadata on every transfer this makes, and the transfer group per payment. */
  metadataKey: 'startup_split',
  groupPrefix: 'ssplit_',
} as const

/** The parts of a Stripe charge on the Frequency account the rule reads. */
export interface ChargeFacts {
  id: string
  createdMs: number
  amountCents: number
  refundedCents: number
  /** Stripe's processing fee on the charge (its balance transaction's fee). */
  stripeFeeCents: number
  /** Money that belongs to a Space or seller and passes through on its way to them: a destination
   *  charge's transfer, or the transfers of a split order. Never Frequency's. */
  passedOnCents: number
  /** A Space sale (destination charge or split order), as opposed to a plan or course Frequency sells. */
  isSpaceSale: boolean
  /** Net of any dispute's balance transactions (negative when money was taken back). */
  disputeNetCents: number
  label: string | null
}

/** What one payment adds to the month's split, in cents. 0 for a payment that never counts. PURE.
 *
 *  Frequency's part of a charge is what it keeps after the Space or seller is paid. Refunds and a lost
 *  dispute come off in proportion; "after_fees" also takes Stripe's fee off, because that money never
 *  arrived. */
export function countedCents(c: ChargeFacts, rule: { basis: SplitBasis; scope: SplitScope; startsAtMs: number }): number {
  // Before the start nothing counts; that is also every payment the retired LIVE-2667 split paid
  // (lib/billing/partner-split.ts ignores any payment from the start on, even one an old link tagged).
  if (c.createdMs < rule.startsAtMs || c.amountCents <= 0) return 0
  if (rule.scope === 'plans_only' && c.isSpaceSale) return 0
  const kept = Math.max(0, c.amountCents - c.passedOnCents)
  const keptShare = kept / c.amountCents
  const refunded = Math.min(c.refundedCents, c.amountCents)
  let cents = Math.round(kept - refunded * keptShare)
  cents += Math.round(Math.min(0, c.disputeNetCents) * keptShare)
  if (rule.basis === 'after_fees') cents -= c.stripeFeeCents
  return cents > 0 ? cents : 0
}

interface PaymentShare {
  chargeId: string
  createdMs: number
  label: string | null
  countedCents: number
  /** Per payee key: this payment's target share in cents. */
  shares: Record<string, number>
  /** What this payment leaves in the Frequency account (above the cap, and the odd cent). */
  staysCents: number
}

export interface MonthSplit {
  key: string
  countedCents: number
  perPayeeCents: number
  capCents: number
  staysCents: number
  payments: PaymentShare[]
}

/** Split one month's payments. PURE. `payments` may come in any order; they are taken oldest first. */
export function splitMonth(
  key: string,
  payments: { chargeId: string; createdMs: number; label: string | null; countedCents: number }[],
  payeeKeys: string[],
  capPerPayeeCents: number,
): MonthSplit {
  const n = Math.max(1, payeeKeys.length)
  let given = 0
  const rows: PaymentShare[] = []
  for (const p of [...payments].sort((a, b) => a.createdMs - b.createdMs || a.chargeId.localeCompare(b.chargeId))) {
    const room = Math.max(0, capPerPayeeCents - given)
    const each = Math.min(room, Math.floor(p.countedCents / n))
    given += each
    const shares: Record<string, number> = {}
    for (const k of payeeKeys) shares[k] = each
    rows.push({ ...p, shares, staysCents: p.countedCents - each * payeeKeys.length })
  }
  const countedTotal = rows.reduce((s, r) => s + r.countedCents, 0)
  return {
    key,
    countedCents: countedTotal,
    perPayeeCents: given,
    capCents: capPerPayeeCents,
    staysCents: countedTotal - given * payeeKeys.length,
    payments: rows,
  }
}

/** Sum of one payee's transfers less what was reversed on them. PURE. */
export function heldCents(transfers: { amount: number; amount_reversed: number }[]): number {
  return transfers.reduce((sum, t) => sum + (t.amount - t.amount_reversed), 0)
}
