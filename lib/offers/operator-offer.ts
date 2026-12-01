// THE TIMED BETA OFFER (try-first funnel). One clock per person, kept on profiles.meta.operator_offer,
// started the first time the person is shown the offer and never restarted. PURE: callers pass the clock.
//
// Honesty rules, enforced in code rather than in copy:
//   - the end instant is fixed at start (start + OFFER_HOURS, capped at the Beta end), so a refresh,
//     a new Space or a cleared cookie cannot move it;
//   - once it has passed, checkout stops charging the Beta price for this person
//     (lib/billing/space-plan-checkout.ts), so the deadline is real.

// THE WELCOME OFFER (owner cards 2026-12-01): from the Founding close on, a new Space owner's clock runs
// 7 days and, while it is live, checkout takes 10% off the first year of Business or Collective. It was a
// 72-hour Beta clock before that ruling.
const OFFER_HOURS = 7 * 24

/** The welcome offer's facts. A surface reads these, never restates them. */
export const WELCOME_OFFER = {
  days: 7,
  percentOff: 10,
  /** The Stripe coupon id (created on first use by lib/billing/welcome-coupon.ts). Repeating for 12 months,
   *  so it covers twelve monthly invoices, or the first yearly one, even after the 14-day trial. */
  couponId: 'space-welcome-first-year',
  months: 12,
  /** The plans it discounts. Network, Non Profit and Independent have their own terms. */
  plans: ['business', 'collective'] as readonly string[],
  /** One plain line, for the strip and the offer page. */
  line: '10% off your first year of Business or Collective',
} as const

const HOUR_MS = 3_600_000

export type OperatorOffer =
  | { status: 'none' }
  | { status: 'live'; startedAtMs: number; endsAtMs: number }
  | { status: 'expired'; startedAtMs: number; endsAtMs: number }

/** The end instant for an offer started at `startedAtMs`: 7 days, never past `capMs` when one is given. */
export function offerEndsAtMs(startedAtMs: number, capMs: number | null): number {
  const natural = startedAtMs + OFFER_HOURS * HOUR_MS
  return capMs !== null && capMs < natural ? capMs : natural
}

/** Read the stored offer off profiles.meta. A missing or malformed record is `none`. */
export function readOperatorOffer(meta: unknown, now: number): OperatorOffer {
  const raw = (meta as { operator_offer?: { startedAt?: unknown; endsAt?: unknown } } | null | undefined)?.operator_offer
  const startedAtMs = typeof raw?.startedAt === 'string' ? Date.parse(raw.startedAt) : NaN
  const endsAtMs = typeof raw?.endsAt === 'string' ? Date.parse(raw.endsAt) : NaN
  if (!Number.isFinite(startedAtMs) || !Number.isFinite(endsAtMs)) return { status: 'none' }
  return now < endsAtMs ? { status: 'live', startedAtMs, endsAtMs } : { status: 'expired', startedAtMs, endsAtMs }
}

/** "2d 04h 12m" / "3h 05m 09s": the remaining time in words a person can read at a glance. */
export function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const d = Math.floor(total / 86_400)
  const h = Math.floor((total % 86_400) / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  if (d > 0) return `${d}d ${pad(h)}h ${pad(m)}m`
  return `${h}h ${pad(m)}m ${pad(s)}s`
}

/** When a welcome-offer Checkout Session expires, in Unix seconds: at the clock's end, but never sooner than
 *  31 minutes (Stripe's floor is 30) nor later than Stripe's 24-hour default. PURE. */
export function welcomeSessionExpiresAt(endsAtMs: number, nowMs: number): number {
  const floor = nowMs + 31 * 60_000
  const ceiling = nowMs + 24 * 3_600_000
  return Math.floor(Math.max(floor, Math.min(ceiling, endsAtMs)) / 1000)
}
