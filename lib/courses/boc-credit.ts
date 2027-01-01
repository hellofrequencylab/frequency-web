// THE COURSE COUNTS TOWARD THE YEAR (owner card 2026-12-11, "Credit $398 thru Mar 31"). Someone who bought The
// Business of Community on its own can buy a Founding Year by March 31 and pay only the difference: the course price
// comes off the Year's one-time line at checkout (lib/billing/space-plan-checkout.ts). The credit is the course order
// itself, so it is used once: the order id rides on the session metadata into founding_members.meta.founding_year
// (lib/billing/founding-year-record.ts), and an order already named there is not offered again.

import { LAUNCH_AT } from '@/lib/core/launch-dates'
import type { SupabaseClient } from '@supabase/supabase-js'
import { BOC_JOURNEY_SLUG } from './boc-offer'

/** The credit, in cents: the course price ($398). */
export const BOC_CREDIT_CENTS = 39800

/** The session and Founder-record key that names the course order a Founding Year was credited from. */
export const BOC_CREDIT_METADATA_KEY = 'boc_credit_order'

/** The end of March 31 in Pacific (07:00 UTC on April 1), the day the Founding Year stops selling. */
const BOC_CREDIT_ENDS_MS = Date.parse(LAUNCH_AT)

/** Is the credit still offered? PURE. */
export function bocCreditOpen(nowMs: number = Date.now()): boolean {
  return nowMs < BOC_CREDIT_ENDS_MS
}

/** The Year's one-time amount after the credit. Never below $1, so a Founding Year is always a paid session (the
 *  Founder recorder refuses a $0 one). PURE. */
export function creditedYearCents(yearCents: number, creditCents: number = BOC_CREDIT_CENTS): number {
  return Math.max(100, yearCents - Math.max(0, creditCents))
}

const PAID_STATUSES = ['paid', 'fulfilled']

/** The id of a paid, unrefunded course order this person bought on their own and has not yet put toward a Founding
 *  Year, or null. FAIL-CLOSED: any read error is null, so a broken lookup charges the full Year rather than giving away
 *  $398 twice. The caller passes the service client: this runs inside the Founding Year checkout
 *  (lib/billing/space-plan-checkout.ts), which already holds one, and the used-order check reads every Space's
 *  Founder record. */
export async function bocCreditOrderFor(
  db: SupabaseClient,
  profileId: string | null | undefined,
  nowMs: number = Date.now(),
): Promise<string | null> {
  if (!profileId || !bocCreditOpen(nowMs)) return null
  try {
    const { data: plan, error: planErr } = await db.from('journey_plans').select('id').eq('slug', BOC_JOURNEY_SLUG).maybeSingle()
    if (planErr || !plan) return null
    const { data: seats, error: seatErr } = await db
      .from('journey_enrollments')
      .select('order_id')
      .eq('plan_id', plan.id)
      .eq('profile_id', profileId)
      .not('order_id', 'is', null)
    if (seatErr || !seats?.length) return null
    const orderIds = seats.map((s) => s.order_id).filter((id): id is string => typeof id === 'string')
    if (!orderIds.length) return null
    const { data: orders, error: orderErr } = await db
      .from('commerce_orders')
      .select('id, status, refunded_at, amount_cents')
      .in('id', orderIds)
      .in('status', PAID_STATUSES)
      .is('refunded_at', null)
      .gte('amount_cents', BOC_CREDIT_CENTS)
    if (orderErr || !orders?.length) return null
    // A JSON-path filter the generated types cannot express, so this one read is untyped.
    const members = db as unknown as {
      from(t: 'founding_members'): {
        select(c: string, o: { count: 'exact'; head: true }): { eq(c: string, v: string): Promise<{ count: number | null; error: unknown }> }
      }
    }
    for (const order of orders) {
      const { count, error: usedErr } = await members
        .from('founding_members')
        .select('id', { count: 'exact', head: true })
        .eq(`meta->founding_year->>${BOC_CREDIT_METADATA_KEY}`, order.id)
      if (usedErr) return null
      if (!count) return order.id
    }
    return null
  } catch (error) {
    console.error('[boc-credit] lookup failed; full Founding Year price applies', { profileId, error })
    return null
  }
}
