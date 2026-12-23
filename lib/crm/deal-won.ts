import 'server-only'
import type Stripe from 'stripe'
import { closeDealAsWon, findOpenDealForPayer } from '@/lib/crm/pipeline'
import { loadRootSpaceId } from '@/lib/spaces/store'
import { startFrameworkForWonDeal } from '@/lib/crm/frameworks'

// WINNING A DEAL (SCAN-1387).
//
// WHY THIS MODULE EXISTS. Nothing on the money path ever read crm_deals, so "Won" was a button a
// person had to remember to press and no deal in production had ever been won. This is the one place
// a deal becomes won, by a person (the Won button, through `markDealWon`) or by a payment
// (`dealWonOnPayment`, called from the Stripe webhook's paid-checkout list).
//
// WHAT COUNTS AS A SALE HERE. Frequency's own pipeline (the root Space) sells Frequency: a Crew
// membership and a Space plan (Business, Collective, Network, and the Founding Year prepay, which is
// a Space plan). A ticket, a tip, a shop order or a donation is a Space's own sale to its own people
// and never closes a Frequency deal. See `isFrequencySale`.
//
// authz-delegated: no caller-supplied scope. `dealWonOnPayment` is reached only from the verified
// Stripe webhook and always resolves the ROOT Space server-side; `markDealWon` is reached from the
// CRM actions, which gate on staff before calling.
//
// EVERYTHING HERE IS BEST-EFFORT. A payment settles whether or not a deal moves, so no path throws.

/** What follows a won deal: its Client Plan opens and fills from the Space's framework, each step
 *  handed to the person in its role (SCAN-1389). Best-effort; the deal is won either way. */
async function afterDealWon(dealId: string, by: string | null = null): Promise<void> {
  await startFrameworkForWonDeal(dealId, by)
}

/**
 * Mark ONE deal won: move it to its Space's won stage, stamp it closed, optionally set what it was
 * worth and leave a note on the card. A deal that is already won is left alone (returns false), so a
 * replayed webhook or a double click does nothing twice. With `fromStageId`, a deal that has since left
 * that stage is left alone too.
 */
export async function markDealWon(
  dealId: string,
  opts: { stageId?: string | null; value?: number | null; note?: string | null; by?: string | null; fromStageId?: string | null } = {},
): Promise<boolean> {
  const won = await closeDealAsWon(dealId, opts)
  if (won) {
    try {
      await afterDealWon(dealId, opts.by ?? null)
    } catch {
      /* the deal is won either way */
    }
  }
  return won
}

/** True for a checkout that sells FREQUENCY itself: a Crew membership (a subscription with no
 *  `kind`, the same rule the webhook's entitlement branch uses) or a Space plan. PURE. */
export function isFrequencySale(s: Pick<Stripe.Checkout.Session, 'mode' | 'metadata'>): boolean {
  const kind = s.metadata?.kind
  if (kind === 'space_plan') return true
  return s.mode === 'subscription' && !kind
}

/** "$441.00" from Stripe's minor units. PURE. */
export function paidLabel(amountTotal: number, currency: string | null | undefined): string {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: (currency || 'usd').toUpperCase() }).format(
      amountTotal / 100,
    )
  } catch {
    return `$${(amountTotal / 100).toFixed(2)}`
  }
}

/**
 * A paid Frequency checkout wins the payer's open deal on the Frequency pipeline. The payer is
 * matched by their member profile, by the owner of the Space they bought the plan for, or by a
 * contact with the checkout's email. No open deal, an unpaid session, a $0 session or a Space's own
 * sale: nothing happens. Safe on every checkout session and on redelivery. Returns the won deal id.
 */
export async function dealWonOnPayment(s: Stripe.Checkout.Session): Promise<string | null> {
  try {
    if (s.payment_status !== 'paid' || typeof s.amount_total !== 'number' || s.amount_total <= 0) return null
    if (!isFrequencySale(s)) return null
    const rootId = await loadRootSpaceId()
    if (!rootId) return null

    const meta = (s.metadata ?? {}) as Record<string, string>
    const isPlan = meta.kind === 'space_plan'
    // A Space plan's client_reference_id is the SPACE, so the person is that Space's owner. A Crew
    // checkout's is the member.
    const buyingSpaceId = isPlan ? meta.space_id || s.client_reference_id || null : null
    const profileIds = [meta.profile_id, isPlan ? null : s.client_reference_id]
    const email = s.customer_details?.email ?? s.customer_email ?? null

    const deal = await findOpenDealForPayer(rootId, { profileIds, email, ownerOfSpaceId: buyingSpaceId })
    if (!deal) return null

    const paid = paidLabel(s.amount_total, s.currency)
    const what = isPlan ? `${meta.plan ? `${meta.plan} ` : ''}plan` : 'Crew membership'
    const won = await markDealWon(deal.id, {
      // Keep a value someone typed; fill it in from the payment when the card had none.
      value: deal.value > 0 ? null : s.amount_total / 100,
      note: `Paid ${paid} for a ${what}. Moved to Won automatically. Stripe checkout ${s.id}.`,
    })
    return won ? deal.id : null
  } catch {
    return null
  }
}
