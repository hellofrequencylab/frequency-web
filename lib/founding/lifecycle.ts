// THE FOUNDER LIFECYCLE: two things, kept apart (LIVE-2721).
//
// A founding_members row used to carry ONE state, `status`, and every reader hung everything off it: the
// public Founder / Founding Business mark AND the paid terms (the locked rate, the locked take rate, the
// Founding Year's no-finder's-fee perk). So a cancellation, which rightly ends the paid terms, also took the
// badge away, and a full refund or a chargeback ended nothing at all.
//
// The owner's rule (2026-12-01): Founding recognition is PERMANENT. It survives renewal, cancellation,
// lapse and rejoin, and only a full refund or a chargeback of the purchase that earned it takes it away.
// The paid terms are a different thing and keep their old rule: they hold while the plan is kept.
//
//   RECOGNITION  the badge. Read by foundingRecognized() below. Stored as `status` plus
//                `meta.recognition` (no migration: the status constraint stays reserved/active/lapsed).
//   PAID TERMS   locked_rate_cents, locked_take_bps, the Founding Year fee perk. Read from
//                `status === 'active'` only (lib/billing/fees.ts), exactly as before.
//
// STATE TABLE. "kept" = meta.recognition.kept_on_lapse_at, "revoked" = meta.recognition.revoked_at.
//
//   from              event                                  to                       badge  paid terms
//   (none)            paid purchase before the cutoff        active                   yes    yes
//   (none)            paid purchase after the cutoff         (none)                   no     no
//   reserved          grant (sweep or targeted)              active                   yes    yes
//   active            renewal / redelivered event            active (no write)        yes    yes
//   active            cancel, unpaid, incomplete_expired     lapsed + kept            yes    no
//   lapsed + kept     rejoin, purchase before the cutoff     active                   yes    yes
//   lapsed + kept     rejoin, purchase after the cutoff      lapsed + kept (no write) yes    no
//   active | lapsed   FULL refund of the earning payment     lapsed + revoked         no     no
//   active | lapsed   chargeback LOST on the earning payment lapsed + revoked         no     no
//   any + revoked     any later Stripe event                 unchanged (sticky)       no     no
//   lapsed (no kept)  (legacy: lapsed by hand before this)   unchanged                no     no
//
// Revocation is STICKY on purpose. A refund does not cancel the Stripe subscription, so the next
// `customer.subscription.updated` for it would otherwise grant the badge straight back. Only an operator,
// by hand, can restore a revoked row. A partial refund and a won dispute change nothing.
//
// PURE + framework-free. The writes live in lib/founding/status.ts.

import { BETA_ENDS_ON } from '@/lib/core/launch-dates'

/** The founding cutoff: midnight Pacific at the end of the beta's last day (BETA_ENDS_ON, January 31,
 *  2027 = 2027-02-01T08:00:00Z). A purchase strictly before it earns founding status. This is the beta
 *  END DATE, not the operator's `pricing_settings.beta_grace` feature window: moving the feature grace
 *  must never move who becomes a Founder. */
export const FOUNDING_CUTOFF_MS = Date.parse(`${BETA_ENDS_ON}T00:00:00-08:00`) + 24 * 60 * 60 * 1000

/** Why a Founder's recognition was taken away. */
export type RecognitionRevokedReason = 'refund' | 'chargeback'

/** What `founding_members.meta.recognition` holds. Every field is optional; an absent object is a row
 *  that never lapsed or was revoked through this module. */
export interface RecognitionMeta {
  /** Set when a paid lapse kept the badge (the row went active -> lapsed through lapseFoundingStatus). */
  kept_on_lapse_at?: string
  /** Set when a full refund or a lost chargeback took the badge away. Sticky. */
  revoked_at?: string
  revoked_reason?: RecognitionRevokedReason
  /** The Stripe charge, refund or dispute id that revoked it (for the operator, never shown publicly). */
  revoked_ref?: string
}

/** Read `meta.recognition` defensively. PURE. */
export function recognitionOf(meta: unknown): RecognitionMeta {
  const m = (meta && typeof meta === 'object' ? (meta as Record<string, unknown>).recognition : null) as unknown
  if (!m || typeof m !== 'object') return {}
  const r = m as Record<string, unknown>
  const out: RecognitionMeta = {}
  if (typeof r.kept_on_lapse_at === 'string') out.kept_on_lapse_at = r.kept_on_lapse_at
  if (typeof r.revoked_at === 'string') out.revoked_at = r.revoked_at
  if (r.revoked_reason === 'refund' || r.revoked_reason === 'chargeback') out.revoked_reason = r.revoked_reason
  if (typeof r.revoked_ref === 'string') out.revoked_ref = r.revoked_ref
  return out
}

/** Is the row's recognition revoked? PURE. */
export function isRecognitionRevoked(meta: unknown): boolean {
  return !!recognitionOf(meta).revoked_at
}

/** Does this row earn the Founder / Founding Business mark? The ONE rule every badge reader uses. PURE.
 *  A reserved row has not graduated; a revoked row lost it; a lapsed row keeps it only when the lapse
 *  came through the recognition-keeping path (a row lapsed by hand before LIVE-2721 stays off). */
export function foundingRecognized(row: { status?: unknown; meta?: unknown }): boolean {
  const rec = recognitionOf(row.meta)
  if (rec.revoked_at) return false
  if (row.status === 'active') return true
  if (row.status === 'lapsed') return !!rec.kept_on_lapse_at
  return false
}

/** Do the paid terms (locked rate, locked take rate, Founding Year fee perk) apply? Only an ACTIVE row
 *  that was not revoked. PURE. */
export function foundingPaidTermsActive(row: { status?: unknown; meta?: unknown }): boolean {
  return row.status === 'active' && !isRecognitionRevoked(row.meta)
}

/** The meta to write when a paid lapse keeps the badge. Keeps the first lapse instant, so a redelivery
 *  is a no-op. PURE. */
export function metaWithKeptOnLapse(meta: unknown, atIso: string): Record<string, unknown> {
  const base = (meta && typeof meta === 'object' ? meta : {}) as Record<string, unknown>
  const rec = recognitionOf(base)
  return { ...base, recognition: { ...rec, kept_on_lapse_at: rec.kept_on_lapse_at ?? atIso } }
}

/** The meta to write when recognition is revoked. Keeps the first revocation (reason and ref), so a
 *  redelivered refund or a refund followed by a chargeback is a no-op. PURE. */
export function metaWithRevoked(
  meta: unknown,
  input: { atIso: string; reason: RecognitionRevokedReason; ref: string | null },
): Record<string, unknown> {
  const base = (meta && typeof meta === 'object' ? meta : {}) as Record<string, unknown>
  const rec = recognitionOf(base)
  if (rec.revoked_at) return base
  return {
    ...base,
    recognition: {
      ...rec,
      revoked_at: input.atIso,
      revoked_reason: input.reason,
      ...(input.ref ? { revoked_ref: input.ref } : {}),
    },
  }
}

// ── WHICH STRIPE EVENTS REVOKE ─────────────────────────────────────────────────────────────────────────

/** A charge, as the refund decision reads it. */
interface ChargeFacts {
  amount: number
  amountRefunded: number
  refunded: boolean
}

/** Is a charge FULLY refunded? Stripe's own `refunded` flag, or every cent back. A partial refund is not
 *  a full refund and never revokes. PURE. */
export function isFullRefund(c: ChargeFacts): boolean {
  if (!Number.isFinite(c.amount) || c.amount <= 0) return false
  return c.refunded === true || (Number.isFinite(c.amountRefunded) && c.amountRefunded >= c.amount)
}

/** Is a closed dispute a chargeback the Space or member LOST? Only `lost` revokes: a dispute that was won,
 *  warned or withdrawn left the payment standing. PURE. */
export function isLostChargeback(status: string | null | undefined): boolean {
  return status === 'lost'
}

/** The invoice that paid for a founding purchase, as the revoke decision reads it. */
interface EarningInvoiceFacts {
  /** `invoice.billing_reason`. Only the subscription's FIRST invoice is the purchase that earned the badge. */
  billingReason: string | null | undefined
  /** The subscription's creation instant, ms epoch (the same instant the grant used). */
  subscriptionCreatedMs: number | null | undefined
}

/** Is this invoice the purchase that EARNED founding status? The subscription's first invoice, on a
 *  subscription created before the cutoff. A refunded renewal, or a refunded rejoin after the cutoff,
 *  did not earn the badge and cannot take it away. PURE. */
export function isEarningInvoice(i: EarningInvoiceFacts): boolean {
  if (i.billingReason !== 'subscription_create') return false
  const at = i.subscriptionCreatedMs
  return typeof at === 'number' && Number.isFinite(at) && at < FOUNDING_CUTOFF_MS
}

/** Was this row's status earned OFF Stripe: a cash payment recorded by hand, a comp, or an owner grant?
 *  Such a row was not bought with a Stripe charge, so no Stripe refund or chargeback can revoke it; an
 *  operator handles those by hand. PURE. */
export function earnedOffStripe(meta: unknown): boolean {
  const m = (meta && typeof meta === 'object' ? meta : {}) as Record<string, unknown>
  if (m.method === 'cash' || m.method === 'comp') return true
  if (typeof m.source === 'string' && m.source.length > 0) return true
  const fy = (m.founding_year && typeof m.founding_year === 'object' ? m.founding_year : {}) as Record<string, unknown>
  return fy.method === 'cash'
}
