// Shared, server-independent cents calculation for settlement and seller statements.
import { sellerKey } from './funds-flow'

// ── The proportion (pure) ───────────────────────────────────────────────────────────────────────

/** One seller share of an order, as the refund divides it. `transferCents` is what the seller was
 *  sent (gross minus the platform fee); a share the platform kept whole has `transferCents` 0. */
export interface RefundSplit {
  key: string
  grossCents: number
  transferCents: number
  /** Cumulative seller cents already committed to the processor. Never move one to another seller. */
  priorTargetCents?: number
}

/** One share of a refund: `refundCents` is this share's part of what the buyer got back, split into
 *  `reversalCents` (taken back from the seller's transfer) and `platformCents` (the platform fee on
 *  that part, which the platform gives up). */
export interface RefundPart {
  key: string
  refundCents: number
  reversalCents: number
  platformCents: number
}

/**
 * Divide a refund across the seller shares of an order, pro rata to each share's gross. PURE.
 *
 * 1. The refund shares are largest-remainder rounded, so they sum EXACTLY to the refund (clamped to
 *    the order gross): the floor of each exact share first, then one cent each to the largest
 *    remainders, ties to the larger share then list order. Already committed cents take precedence.
 * 2. Each refund share is split transfer:gross into the seller's reversal and the platform's fee.
 *    The reversal is floored, so a rounding cent is the platform's and never taken from a seller,
 *    and a full refund reverses each transfer exactly (a share of g returns g × t / g = t).
 * So a reversal never exceeds its transfer, and reversal + platform = refund for every share.
 */
export function proportionRefund(refundedCents: number, splits: RefundSplit[]): RefundPart[] {
  const clean = splits.map((s) => {
    const gross = Math.max(0, Math.trunc(Number(s.grossCents) || 0))
    return { key: s.key, gross, transfer: Math.max(0, Math.min(gross, Math.trunc(Number(s.transferCents) || 0))) }
  })
  const total = clean.reduce((n, s) => n + s.gross, 0)
  const zero = () => clean.map((s) => ({ key: s.key, refundCents: 0, reversalCents: 0, platformCents: 0 }))
  if (total <= 0) return zero()
  const refund = Math.max(0, Math.min(total, Math.round(Number.isFinite(refundedCents) ? refundedCents : 0)))
  if (refund === 0) return zero()

  // BigInt: a refund times a gross can pass 2^53 on an order of a few hundred thousand dollars.
  const bigRefund = BigInt(refund)
  const bigTotal = BigInt(total)
  const shares = clean.map((s, i) => {
    const exact = bigRefund * BigInt(s.gross)
    const cents = exact / bigTotal
    // With three or more shares, a seller's largest-remainder award can
    // shrink as the refund grows. The processor cannot take back a reversal.
    // Reserve the minimum gross that accounts for the committed net target.
    const transfer = BigInt(s.transfer)
    const prior = splits[i].priorTargetCents ?? 0
    const target = BigInt(Number.isSafeInteger(prior) ? Math.max(0, Math.min(s.transfer, prior)) : 0)
    const minimum = s.transfer ? Number((target * BigInt(s.gross) + transfer - BigInt(1)) / transfer) : 0
    return { i, cents: Number(cents), floor: Number(cents), rem: exact % bigTotal, minimum }
  })
  // An older delivery cannot contain the full committed amount. Keep
  // computing its plain allocation; the caller discards a stale target.
  const stale = shares.reduce((n, s) => n + s.minimum, 0) > refund
  if (!stale) {
    for (const s of shares) s.cents = Math.max(s.floor, s.minimum)
  }
  let left = refund - shares.reduce((n, s) => n + s.cents, 0)
  const byRemainder = [...shares].sort((a, b) => {
    if (a.rem !== b.rem) return a.rem > b.rem ? -1 : 1
    return clean[b.i].gross - clean[a.i].gross || a.i - b.i
  })
  for (const s of byRemainder) {
    if (left <= 0) break
    if (s.cents > s.floor) continue
    s.cents += 1
    left -= 1
  }

  // In a wider cart several earlier awards can use up more than all
  // remainder cents. Withhold only the uncommitted cents, smallest
  // remainder first. The feasibility check above bounds this adjustment.
  if (left < 0) {
    const ascending = byRemainder.reverse()
    while (left < 0) {
      for (const s of ascending) {
        if (!left) break
        if (s.cents > s.minimum) {
          s.cents -= 1
          left += 1
        }
      }
    }
  }

  return clean.map((s, i) => {
    const cents = shares[i].cents
    const reversal = s.gross > 0 ? Number((BigInt(cents) * BigInt(s.transfer)) / BigInt(s.gross)) : 0
    return { key: s.key, refundCents: cents, reversalCents: reversal, platformCents: cents - reversal }
  })
}

/**
 * Immutable checkout order resolves equal remainders. Postgres can return tied
 * timestamps in either order. A zero-net share has no transfer, so its gross
 * belongs in the single platform remainder, just as in reverseSplitTransfers.
 * Legacy orders may lack a plan. Never use this read to authorize a payout.
 */
export function checkoutRefundShares(metadata: unknown, total: number): RefundSplit[] | null {
  const split = (metadata as { split?: unknown } | null)?.split
  if (!Array.isArray(split) || !split.length) return null
  const shares: RefundSplit[] = []
  const keys = new Set<string>()
  let remaining = total
  let platform = 0
  for (const raw of split) {
    const gross = raw?.gross_cents
    const fee = raw?.platform_fee_cents
    const card = raw?.processing_fee_cents ?? 0
    if (![gross, fee, card].every(Number.isSafeInteger) || gross <= 0 || fee < 0 || card < 0 || fee + card > gross) return null
    remaining -= gross
    if (gross === fee + card) {
      platform += gross
      continue
    }
    if (raw.owner_kind !== 'space' && raw.owner_kind !== 'profile') return null
    const key = sellerKey(raw)
    if (keys.has(key)) return null
    keys.add(key)
    shares.push({ key, grossCents: gross, transferCents: gross - fee - card })
  }
  if (remaining !== 0) return null
  if (platform) shares.push({ key: '', grossCents: platform, transferCents: 0 })
  return shares
}
