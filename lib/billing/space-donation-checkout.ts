// SPACE DONATION CHECKOUT (LIVE-235). A one-off gift to a Space's published fund
// (space_donation_asks), settled as a Stripe Connect DESTINATION CHARGE: the gross transfers to the
// space OWNER's connected account and the platform keeps an application fee equal to the space plan's
// take-rate at the classified order source, which is 0 on a gift from the space's own people
// (ADR-811 §A). ADR-1291 pins the funds flow: destination charges on Express accounts, platform as
// merchant of record. Server-only.
//
// 🔴 WHY THIS FILE EXISTS. Donations were the only one of the five money loops with NO checkout at
// all. The ask surface has shipped since 20260716000000, the owner editor works, the member Donate
// card renders quick-pick amounts, and underneath them sat a line admitting that pressing one did
// nothing. Production holds 0 rows in space_donation_asks, which is what an operator does with a
// configuration screen that cannot produce money.
//
// THE TEMPLATE IS lib/billing/space-membership-checkout.ts, deliberately: it is the loop that works.
// The differences are the two a gift actually has. (1) mode 'payment', not 'subscription', so the fee
// is an absolute `application_fee_amount` rather than a percent. (2) the donor may be SIGNED OUT: a
// gift does not require an account, so donor_profile_id is nullable and the source classification
// degrades to 'self' (the fail-safe direction, which never bills a network rate we cannot justify).
//
// GATED like every other channel: no-ops unless `stripe` is configured AND payoutsLive(), and the
// space owner must have a Connect account that is payout-ready. Since ADR-1709 (LIVE-753, superseding
// ADR-914's "never gate the transaction") the operator's plan IS a gate: a donation is money, and only
// a Space on Business or above takes money (space_payments, lib/pricing/payments-gate.ts, outside the
// grace window). Tips to a person stay open at 0% on every tier (lib/billing/tips.ts).

import { enqueue } from '@/lib/queue/outbox'
import { TerminalQueueError } from '@/lib/queue/terminal-error'
import { notifyDonationRefund } from './sale-refund-notify'
import type Stripe from 'stripe'
import type { SupabaseClient } from '@supabase/supabase-js'
import { stripe, appUrl } from './stripe'
import { checkoutReturnFields, resolveCheckoutSession, type CheckoutUi } from './checkout-ui'
import { getConnectStatus, payoutsLive } from './connect'
import { sellerFeesNow } from './card-fee'
import { guestCoversCardFeeCents } from './processing-fee'
import { GUEST_CARD_FEE_LINE, GUEST_CARD_FEE_META, guestCardFeeApplies } from './guest-card-fee'
import { spaceMayTakeDonations } from '@/lib/pricing/paying-accounts'
import { sandboxRefusal } from '@/lib/spaces/sandbox-guard'
import { classifyOrderSource } from '@/lib/commerce/order-source'
import { effectiveOrderSource } from '@/lib/pricing/network-world'
import { createAdminClient } from '@/lib/supabase/admin'
import { recordFinancialTransaction, ENTITY_ID } from '@/lib/finance/record'
import { receiptEmailFor } from './receipt-address'
import { sendDonationReceipts } from './donation-receipt'
import { DISPUTED_REFUND } from '@/lib/commerce/orders-view'
import { checkoutGaMetadata } from '@/lib/analytics/ga-client-id'

/** Frequency's fee on a donation: none, whoever the donor is (owner ruling 2026-11-19, LIVE-2449). */
export const DONATION_FINDERS_FEE_CENTS = 0

/** Gift bounds. The floor keeps a gift above the card fee that would eat it; the ceiling is the same
 *  sanity bound the ask editor already clamps a suggested amount to. */
export const DONATION_MIN_CENTS = 100
const DONATION_MAX_CENTS = 100_000_000

/** Member-facing copy for a gift that could not start. One string so every failure arm agrees. */
const DONATION_START_FAILED = 'Could not start your gift. Please try again.'

function db(): SupabaseClient {
  return createAdminClient()
}

/**
 * Is this Supabase error just "the table is not there yet"?
 *
 * 🔴 THE ONE ORDERING HAZARD IN THIS FILE. Migrations are applied to production by hand through the
 * SQL editor (house style), so there is a real window where this code is deployed and
 * `space_donations` is not. Every OTHER entry point in this module is guarded by
 * `metadata.kind === 'space_donation'`, which cannot be true before a donation checkout has run, so
 * they never reach the table in that window. The REFUND path is the exception: `charge.refunded`
 * carries no session metadata, so it runs for every full refund on the platform, and a thrown
 * "relation does not exist" would 500 the Stripe webhook into a redelivery loop that also re-fires
 * the ticket, commerce, tip and supporter refund handlers beside it.
 *
 * So a MISSING TABLE is a no-op (there can be no donation to refund) and every other error still
 * throws, which keeps the real guarantee: a refund the database refuses is never acked as done.
 * 42P01 is Postgres `undefined_table`; PGRST205 is PostgREST's schema-cache miss for the same thing.
 */
function isMissingTable(error: { code?: string | null } | null | undefined): boolean {
  return error?.code === '42P01' || error?.code === 'PGRST205'
}

export interface DonationCheckoutResult {
  url?: string
  /** Set INSTEAD of `url` when the caller asked for an on-page card form (LIVE-359). Callers branch
   *  on which one arrived, never on which one they asked for -- see `./checkout-ui`. */
  clientSecret?: string
  /** Rides ALONGSIDE `clientSecret` on the elements path so the control can settle without the
   *  webhook (LIVE-367). Same field `resolveCheckoutSession` already returns. */
  sessionId?: string
  error?: string
}

/** PURE: clamp + validate a donor's chosen amount. Returns the charge in cents, or the member-facing
 *  refusal. Exported so the button, the action and this module all enforce the same floor. */
export function resolveDonationCents(raw: unknown): { cents: number } | { error: string } {
  const cents = Math.round(Number(raw))
  if (!Number.isFinite(cents) || cents <= 0) return { error: 'Enter an amount.' }
  if (cents < DONATION_MIN_CENTS) return { error: `Minimum gift is $${DONATION_MIN_CENTS / 100}.` }
  if (cents > DONATION_MAX_CENTS) return { error: 'That amount is too large.' }
  return { cents }
}

interface SpaceRow {
  id: string
  slug: string | null
  owner_profile_id: string | null
  plan: string | null
  network_connected: boolean | null
  name: string | null
  brand_name: string | null
  preferences?: unknown
}

/**
 * Create a one-off Checkout for a gift to a Space's fund. Returns the hosted URL, or a member-facing
 * error when the gift cannot start.
 *
 * authz-delegated: giving needs no permission (anyone may give to a public fund), so the only
 * authority questions are "does this Space have an ACTIVE ask" and "can its owner receive money".
 * The donor id is resolved by the caller from the session and never posted by the client.
 */
export async function createSpaceDonationCheckout(opts: {
  spaceId: string
  amountCents: number
  donorProfileId: string | null
  message?: string | null
  /** `'elements'` asks for an ON-PAGE card form and returns `clientSecret` instead of `url`
   *  (LIVE-359). Hosted stays the default, so no existing caller changes behaviour. */
  ui?: CheckoutUi
  /** FH-046S: the approved Hunt ask this gift answers. Only lib/billing/donation-actions.ts sets it,
   *  after lib/hunts/donation-sync.ts has checked every gate. It tags the session so the webhook can
   *  mirror the gift, and changes nothing about the charge, the fee or the receipt. */
  huntAskId?: string | null
  /** LIVE-4895: a signed-out donor on a Space WEBSITE gives with just an email. It prefills the checkout and is where the
   *  first-party receipt goes (the settle reads it back off the session). Ignored when the donor is signed in. */
  guestEmail?: string | null
  /** LIVE-4895: the website's own return pages, built by lib/sites/site-give-actions.ts from the Space's site address so a
   *  gift on the site comes back to the site. Absent means the Space page, as before. */
  returnTo?: { successUrl: string; cancelUrl: string }
}): Promise<DonationCheckoutResult> {
  if (!stripe) return { error: 'Giving is not turned on yet.' }
  if (!(await payoutsLive())) return { error: 'Giving is not turned on yet.' }
  const requestedUi: CheckoutUi = opts.ui === 'elements' ? 'elements' : 'hosted'

  const amountCheck = resolveDonationCents(opts.amountCents)
  if ('error' in amountCheck) return { error: amountCheck.error }
  const gift = amountCheck.cents

  try {
    const { data: spaceData } = await db()
      .from('spaces')
      .select('id, slug, owner_profile_id, plan, network_connected, name, brand_name, preferences')
      .eq('id', opts.spaceId)
      .maybeSingle()
    const space = (spaceData ?? null) as SpaceRow | null
    if (!space?.id || !space.owner_profile_id) return { error: 'This fund is not available.' }

    // THE PAYING-ACCOUNT RULE (LIVE-753, ADR-1978). The donor sees a neutral sentence, never the Space's plan.
    // Donations are the one channel a free Space may open, and only when its owner pays for Crew
    // (ADR-1978, lib/pricing/paying-accounts.ts).
    if (!(await spaceMayTakeDonations(space.id, { plan: space.plan ?? null, ownerProfileId: space.owner_profile_id }))) {
      return { error: 'This fund is not open right now.' }
    }
    // LIVE-3782: a practice sandbox never takes money.
    const sandbox = await sandboxRefusal(space.id)
    if (sandbox) return { error: sandbox }

    // The owner must be able to receive money. This is the ONE remaining prerequisite on every money
    // path, and LIVE-233 puts the shared Connect prompt in front of it on the operator's side, so an
    // operator reaching this refusal has already been offered the fix where they set the fund up.
    const ownerStatus = await getConnectStatus(space.owner_profile_id)
    if (!ownerStatus.accountId || !ownerStatus.ready) {
      return { error: 'This space cannot take gifts yet. Follow it to hear when giving opens.' }
    }

    // The ACTIVE ask is what the donor is giving to. A hidden or absent ask means the fund is closed.
    const { data: askData } = await db()
      .from('space_donation_asks')
      .select('id, fund_label, is_active')
      .eq('space_id', space.id)
      .maybeSingle()
    const ask = (askData ?? null) as { id?: string; fund_label?: string | null; is_active?: boolean | null } | null
    if (!ask?.id || ask.is_active === false) return { error: 'This fund is not open right now.' }

    // WHERE THE DONOR CAME FROM (ADR-811 §A) is still classified and stored on the row, so a Space can
    // see which gifts the network brought. A SIGNED-OUT donor cannot be related to anyone, so
    // classification degrades to 'self'.
    const { source } = opts.donorProfileId
      ? await classifyOrderSource({
          buyerProfileId: opts.donorProfileId,
          sellerProfileId: space.owner_profile_id,
          sellerSpaceId: space.id,
        })
      : { source: 'self' as const }
    // A standalone (disconnected) Space has left the graph, so it can have no network-sourced revenue
    // (ADR-811 §3) and the source collapses to self regardless of any referral signal.
    const effective = effectiveOrderSource(source, space.network_connected)
    // NO FINDER'S FEE ON A GIFT, EVER (owner ruling 2026-11-19, LIVE-2449): 0% on every donation,
    // even from a donor Frequency introduced. The seller still bears the card fee once the
    // pass-through is on (sellerFeesNow below), exactly as on any other sale.
    const fee = DONATION_FINDERS_FEE_CENTS

    // GUEST COVERS THE CARD FEE (LIVE-2472): the Space's own opt-in, and only once the card fee passes
    // through. The donor pays the gift plus this line and the fund keeps the gift. `amount` is what the
    // donor pays in full, and it is what the row stores, so every later reader works from the real charge.
    const guestFee = guestCardFeeApplies(space.preferences) ? guestCoversCardFeeCents(gift) : 0
    const amount = gift + guestFee
    // The line has to be seen before paying, and only the hosted page lists line items (./guest-card-fee.ts).
    const ui: CheckoutUi = guestFee > 0 ? 'hosted' : requestedUi

    const fundLabel = (ask.fund_label ?? '').trim() || 'the fund'
    const spaceName = (space.brand_name ?? space.name ?? 'this space').trim()
    const message = opts.message?.trim().slice(0, 280) || null
    const backHref = `${appUrl()}/spaces/${space.slug ?? space.id}`
    const metadata: Record<string, string> = {
      kind: 'space_donation',
      space_id: space.id,
      ask_id: ask.id,
      ...(opts.donorProfileId ? { donor_profile_id: opts.donorProfileId } : {}),
      ...(opts.huntAskId ? { hunt_ask_id: opts.huntAskId } : {}),
      ...(guestFee > 0 ? { [GUEST_CARD_FEE_META]: String(guestFee) } : {}),
      ...(await checkoutGaMetadata()),
    }

    const donorReceiptEmail = await receiptEmailFor(opts.donorProfileId)
    const guestEmail = !opts.donorProfileId ? (opts.guestEmail ?? '').trim().toLowerCase() || null : null

    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: 'usd',
            unit_amount: gift,
            product_data: {
              name: `${fundLabel} (${spaceName})`,
              ...(message ? { description: message } : {}),
            },
          },
        },
        ...(guestFee > 0
          ? [{ quantity: 1, price_data: { currency: 'usd', unit_amount: guestFee, product_data: { name: GUEST_CARD_FEE_LINE } } }]
          : []),
      ],
      // Connect destination charge: the application fee stays with the platform, the rest transfers
      // to the owner. It is Frequency's fee plus the card fee once the pass-through is on
      // (./card-fee.ts); `platform_fee_cents` on the row stays Frequency's fee alone.
      payment_intent_data: {
        application_fee_amount: sellerFeesNow(amount, fee).applicationFeeCents,
        transfer_data: { destination: ownerStatus.accountId },
        // Stripe's own receipt, as a backstop (LIVE-344). A SIGNED-OUT donor has no account address
        // to resolve, so the field is simply absent for them and Stripe's checkout-collected address
        // is all there is; the first-party gift receipt (./donation-receipt.ts) reaches them either
        // way, because the settle reads that address off the session.
        ...(donorReceiptEmail ? { receipt_email: donorReceiptEmail } : {}),
        metadata,
      },
      ...(opts.donorProfileId ? { client_reference_id: opts.donorProfileId } : {}),
      ...(guestEmail ? { customer_email: guestEmail } : {}),
      metadata,
      ...checkoutReturnFields(ui, opts.returnTo ?? {
        successUrl: `${backHref}?donation=thanks&session_id={CHECKOUT_SESSION_ID}`,
        cancelUrl: backHref,
      }),
    })

    // The PENDING row is what recordSpaceDonationFromSession flips to succeeded. Written BEFORE the
    // URL is handed back and CHECKED, for the reason lib/billing/tips.ts learned the hard way: a
    // silently failed insert leaves a payable session with nothing behind it, so the donor pays and
    // the webhook finds no row to advance. On a failed insert the session is expired so it cannot be
    // paid into a void, and the error is surfaced instead of the URL.
    const { error: pendingErr } = await db()
      .from('space_donations')
      .insert({
        space_id: space.id,
        ask_id: ask.id,
        donor_profile_id: opts.donorProfileId,
        amount_cents: amount,
        platform_fee_cents: fee,
        currency: 'usd',
        source: effective,
        message,
        status: 'pending',
        stripe_checkout_session_id: session.id,
      })
    if (pendingErr) {
      console.error('[space-donation] pending insert failed', pendingErr.message)
      try {
        await stripe.checkout.sessions.expire(session.id)
      } catch {
        // Best-effort: an un-expired session simply lapses on its own. We refuse the URL either way.
      }
      return { error: DONATION_START_FAILED }
    }

    // The shared degrade (./checkout-ui) returns its own generic refusal when there is nothing to
    // hand back; this path has a fund-specific one, so map it rather than leak the generic string.
    const handed = resolveCheckoutSession(session, ui, 'space-donation')
    if (handed.error) return { error: DONATION_START_FAILED }
    // A Hunt gift always carries its session id back (hosted too), so the caller can mirror it as started.
    return opts.huntAskId ? { ...handed, sessionId: session.id } : handed
  } catch (err) {
    console.error('[space-donation] checkout failed', err instanceof Error ? err.message : String(err))
    return { error: DONATION_START_FAILED }
  }
}

type DonationLedgerRow = {
  id: string
  platform_fee_cents: number | null
  donor_profile_id: string | null
  currency: string | null
  receipt_state: 'pending' | 'queued' | 'failed' | null
  disputed_at?: string | null
}
type DonationReceiptRow = DonationLedgerRow & {
  space_id: string
  ask_id: string | null
  amount_cents: number | null
  message: string | null
  succeeded_at: string
  stripe_payment_intent_id: string | null
  stripe_checkout_session_id: string
}

const DONATION_LEDGER = 'id, platform_fee_cents, donor_profile_id, currency, receipt_state, disputed_at'
const DONATION_RECEIPT = `${DONATION_LEDGER}, space_id, ask_id, amount_cents, message, succeeded_at, stripe_payment_intent_id, stripe_checkout_session_id`

async function recordGiftFee(row: DonationLedgerRow, paymentIntentId: string | null, refund = false) {
  await recordFinancialTransaction({
    entityId: ENTITY_ID.labs,
    revenueType: refund ? 'refund' : 'commerce',
    amountCents: (refund ? -1 : 1) * (row.platform_fee_cents ?? 0),
    profileId: row.donor_profile_id,
    currency: row.currency ?? 'usd',
    stripePaymentIntentId: paymentIntentId,
    sourceTable: 'space_donations',
    sourceId: row.id,
    idempotencyKey: refund ? `space-donation-refund:${row.id}` : `space-donation:${row.id}`,
  })
}

async function queueGiftReceipts(row: DonationReceiptRow, donorEmail: string | null): Promise<boolean> {
  let queued = false
  try {
    await sendDonationReceipts({
      strict: true,
      id: row.id,
      spaceId: row.space_id,
      askId: row.ask_id,
      donorProfileId: row.donor_profile_id,
      amountCents: row.amount_cents ?? 0,
      platformFeeCents: row.platform_fee_cents ?? 0,
      currency: row.currency,
      message: row.message,
      succeededAt: row.succeeded_at,
      donorEmail,
    })
    queued = true
  } catch {
    // A refused transactional send stays refused. Do not store the reason,
    // the address or the donor's note in a second place.
    console.error('[space-donation] receipt needs attention', { donationId: row.id })
  }
  // A slow failed attempt cannot replace an already queued receipt.
  const { error } = await db().from('space_donations')
    .update({ receipt_state: queued ? 'queued' : 'failed' })
    .eq('id', row.id).eq('status', 'succeeded').in('receipt_state', ['pending', 'failed'])
  if (error) throw new Error('Could not record gift receipt status')
  return queued
}

/** Only settle paid donations. Redelivery repairs unfinished work, with the
 * same unique keys in the ledger, both outbox jobs and the Space notice. */
export async function recordSpaceDonationFromSession(session: Stripe.Checkout.Session): Promise<void> {
  if (session.metadata?.kind !== 'space_donation' || session.payment_status !== 'paid') return
  const paymentIntentId =
    typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id ?? null

  const { data: updated, error } = await db()
    .from('space_donations')
    .update({
      status: 'succeeded',
      receipt_state: 'pending',
      succeeded_at: new Date().toISOString(),
      stripe_payment_intent_id: paymentIntentId,
      updated_at: new Date().toISOString(),
    })
    .eq('stripe_checkout_session_id', session.id)
    .eq('status', 'pending')
    .select(DONATION_RECEIPT)
  if (error) {
    if (isMissingTable(error)) return
    throw new Error(`[space-donation] settle failed (session=${session.id}): ${error.message}`)
  }
  let rows = (updated ?? []) as DonationReceiptRow[]
  if (!rows.length) {
    const pending = await db().from('space_donations').select(DONATION_RECEIPT)
      .eq('stripe_checkout_session_id', session.id).eq('status', 'succeeded')
      .in('receipt_state', ['pending', 'failed'])
    if (pending.error) throw new Error('Could not check pending gift receipts')
    rows = (pending.data ?? []) as DonationReceiptRow[]
  }
  for (const row of rows) {
    await recordGiftFee(row, paymentIntentId)
    // No receipt while a bank holds the money in a chargeback. It can be sent again if the gift is won.
    if (!row.disputed_at) await queueGiftReceipts(row, session.customer_details?.email ?? null)
  }
}

/** Room for recovery after webhook retries. The owner supplies neither
 * an address nor provider session id. No new charge, consent or subscription. */
export async function retryDonationReceipt(spaceId: string, donationId: string): Promise<boolean> {
  if (!stripe) return false
  const { data, error } = await db().from('space_donations').select(DONATION_RECEIPT)
    .eq('id', donationId).eq('space_id', spaceId).eq('status', 'succeeded')
    .in('receipt_state', ['pending', 'failed']).maybeSingle()
  if (error || !data) return false
  const row = data as DonationReceiptRow
  if (row.disputed_at || !row.stripe_checkout_session_id || !row.stripe_payment_intent_id) return false
  const session = await stripe.checkout.sessions.retrieve(row.stripe_checkout_session_id)
  const paymentId = typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id
  if (
    session.id !== row.stripe_checkout_session_id || session.payment_status !== 'paid' ||
    session.metadata?.kind !== 'space_donation' || session.metadata.space_id !== spaceId ||
    paymentId !== row.stripe_payment_intent_id
  ) return false
  await recordGiftFee(row, paymentId)
  return queueGiftReceipts(row, session.customer_details?.email ?? null)
}

/** Webhook-independent reconcile on the success redirect: retrieve the session and settle it. Returns
 *  the gross (cents) when it was a paid donation, else null. Mirrors recordTipFromSessionId. */
export async function recordSpaceDonationFromSessionId(sessionId: string): Promise<number | null> {
  if (!stripe) return null
  let session: Stripe.Checkout.Session
  try {
    session = await stripe.checkout.sessions.retrieve(sessionId)
  } catch {
    return null
  }
  if (session.metadata?.kind !== 'space_donation' || session.payment_status !== 'paid') return null
  await recordSpaceDonationFromSession(session)
  return session.amount_total ?? null
}

/** Release a donation whose Checkout expired or whose delayed payment failed, so a `pending` row does
 *  not sit in the fund view forever. Idempotent (pending -> abandoned only). No-ops for a non-donation. */
export async function abandonSpaceDonationFromSession(session: Stripe.Checkout.Session): Promise<void> {
  if (session.metadata?.kind !== 'space_donation') return
  await db()
    .from('space_donations')
    .update({ status: 'abandoned', updated_at: new Date().toISOString() })
    .eq('stripe_checkout_session_id', session.id)
    .eq('status', 'pending')
}

/**
 * Flip a `succeeded` donation to `refunded` and reverse its ledger entry (idempotent; keyed on the
 * PaymentIntent, succeeded -> refunded only). Mirrors recordTipRefund: a negative 'refund' row on the
 * same entity for exactly the fee the succeed path booked, so the ledger stays an honest net.
 *
 * Like the settle, the status flip throws rather than swallowing: a refund the DB refuses to record
 * would be acked 200 and lost.
 */
async function recordSpaceDonationRefund(
  paymentIntentId: string | null,
  scope?: { donationId: string; spaceId: string },
  notify = true,
): Promise<void> {
  if (!paymentIntentId) return
  let flip = db()
    .from('space_donations')
    .update({ status: 'refunded', refund_ledger_pending: true, refunded_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq('stripe_payment_intent_id', paymentIntentId)
    .eq('status', 'succeeded')
  if (scope) flip = flip.eq('id', scope.donationId).eq('space_id', scope.spaceId)
  const { data: updated, error } = await flip.select(DONATION_LEDGER)
  if (error) {
    if (!scope && isMissingTable(error)) return
    throw new Error(`[space-donation] refund flip failed (pi=${paymentIntentId}): ${error.message}`)
  }
  let rows = (updated ?? []) as DonationLedgerRow[]
  const first = rows.length > 0
  if (!first) {
    let check = db().from('space_donations').select(DONATION_LEDGER)
      .eq('stripe_payment_intent_id', paymentIntentId).eq('status', 'refunded').eq('refund_ledger_pending', true)
    if (scope) check = check.eq('id', scope.donationId).eq('space_id', scope.spaceId)
    const pending = await check
    if (pending.error) throw new Error('Could not check gift reversal status')
    rows = (pending.data ?? []) as DonationLedgerRow[]
  }
  for (const row of rows) {
    if (first && notify) await notifyDonationRefund(row.id)
    // Settlement could have failed after the status flip but before the fee.
    if (row.receipt_state === 'pending') await recordGiftFee(row, paymentIntentId)
    await recordGiftFee(row, paymentIntentId, true)
    const marker = await db().from('space_donations').update({ refund_ledger_pending: false })
      .eq('id', row.id).eq('status', 'refunded')
    if (marker.error) throw new Error('Could not confirm gift reversal')
  }
}

/** A gift lost to a chargeback: the same record as a refund, without telling the donor we refunded them.
 *  The bank already paid them. Idempotent, and it finishes a ledger write an earlier attempt missed. */
export async function recordLostSpaceDonation(paymentIntentId: string): Promise<void> {
  await recordSpaceDonationRefund(paymentIntentId, undefined, false)
}

export const DONATION_REFUND_KIND = 'space-donation-refund'
const giftKey = (id: string) => `space-donation-refund:${id}`
const HOLD = 'This refund needs review. Check the original payment before retrying.'
const WAIT = 'Refund confirmation is pending. We will check again automatically.'

function holdForReview(): never {
  throw new TerminalQueueError(HOLD)
}

/** Only the existing owner/admin action can start a refund. Persist its full-charge instruction
 * before contacting the provider. A lost response then has the same recovery path as a failed
 * ledger write, and a second click cannot start a second operation. */
export async function refundSpaceDonation(donationId: string, spaceId: string): Promise<{ ok?: true; error?: string }> {
  if (!stripe || !(await payoutsLive())) return { error: 'Giving is not turned on yet.' }
  const { data: row, error } = await db()
    .from('space_donations')
    .select('id, status, refunded_at, disputed_at, stripe_payment_intent_id, stripe_checkout_session_id, amount_cents, currency')
    .eq('id', donationId)
    .eq('space_id', spaceId)
    .maybeSingle()
  if (error) return { error: 'We could not read that donation. Try again.' }
  if (!row) return { error: 'Donation not found.' }
  if (row.status === 'refunded') return { ok: true }
  if (row.status !== 'succeeded' || row.refunded_at) return { error: 'Only a completed donation can be refunded.' }
  if (row.disputed_at) return { error: DISPUTED_REFUND }
  const instruction = {
    donationId,
    spaceId,
    intent: row.stripe_payment_intent_id,
    session: row.stripe_checkout_session_id,
    amount: row.amount_cents,
    currency: row.currency,
  }
  if (
    !instruction.intent ||
    !instruction.session ||
    !instruction.currency ||
    !Number.isSafeInteger(instruction.amount) ||
    instruction.amount <= 0
  ) {
    return { error: HOLD }
  }
  const dedupeKey = giftKey(donationId)
  try {
    const queued = await enqueue(DONATION_REFUND_KIND, instruction, {
      dedupeKey,
      runAfter: new Date(Date.now() + 60_000),
    })
    if (!queued.enqueued) {
      const { data: prior } = await db()
        .from('notification_queue')
        .select('status')
        .eq('kind', DONATION_REFUND_KIND)
        .eq('dedupe_key', dedupeKey)
        .maybeSingle()
      return { error: prior?.status === 'pending' || prior?.status === 'processing' ? WAIT : HOLD }
    }
  } catch {
    return { error: 'We could not save the refund request. Please try again.' }
  }
  try {
    await runDonationRefund(instruction)
    return { ok: true }
  } catch (err) {
    if (!(err instanceof TerminalQueueError)) return { error: WAIT }
    // A definitive mismatch is not a transient failure. Retain the job for staff review.
    const { error: failure } = await db()
      .from('notification_queue')
      .update({ status: 'failed', last_error: HOLD, updated_at: new Date().toISOString() })
      .eq('kind', DONATION_REFUND_KIND)
      .eq('dedupe_key', dedupeKey)
      .eq('status', 'pending')
    if (failure) console.error('[space-donation] could not hold refund for review', { donationId })
    return { error: HOLD }
  }
}

/** Revalidate the durable instruction and current Space record on every attempt.
 * No retry guesses a balance, changes a key, or issues a top-up for a partial refund. */
export async function runDonationRefund(payload: Record<string, unknown>): Promise<void> {
  try {
    await settleDonationRefund(payload)
  } catch (err) {
    if (err instanceof TerminalQueueError) throw err
    // Outbox failures persist in staff-visible rows. Never copy raw provider
    // details, payment identifiers or donor data into those messages.
    throw new Error('Donation refund has not been confirmed')
  }
}

async function settleDonationRefund(payload: Record<string, unknown>): Promise<void> {
  const { donationId, spaceId, intent, amount, currency, session } = payload
  if (
    typeof donationId !== 'string' ||
    !donationId ||
    typeof spaceId !== 'string' ||
    !spaceId ||
    typeof intent !== 'string' ||
    !intent ||
    typeof session !== 'string' ||
    !session ||
    typeof amount !== 'number' ||
    !Number.isSafeInteger(amount) ||
    amount <= 0 ||
    typeof currency !== 'string' ||
    !currency
  )
    holdForReview()
  const [job, gift] = await Promise.all([
    db()
      .from('notification_queue')
      .select('payload,status')
      .eq('kind', DONATION_REFUND_KIND)
      .eq('dedupe_key', giftKey(donationId))
      .maybeSingle(),
    db()
      .from('space_donations')
      .select(
        'status, refunded_at, stripe_payment_intent_id, stripe_checkout_session_id, amount_cents, currency, refund_ledger_pending',
      )
      .eq('id', donationId)
      .eq('space_id', spaceId)
      .maybeSingle(),
  ])
  if (job.error || gift.error) throw new Error('Could not read the donation refund request')
  const saved = job.data?.payload
  const row = gift.data
  if (
    !saved ||
    !row ||
    !['pending', 'processing'].includes(job.data?.status) ||
    saved.donationId !== donationId ||
    saved.spaceId !== spaceId ||
    saved.intent !== intent ||
    saved.amount !== amount ||
    saved.currency !== currency ||
    saved.session !== session ||
    row.stripe_payment_intent_id !== intent ||
    row.stripe_checkout_session_id !== session ||
    row.amount_cents !== amount ||
    row.currency !== currency
  )
    holdForReview()
  if (row.status === 'refunded') {
    if (row.refund_ledger_pending) await recordSpaceDonationRefund(intent, { donationId, spaceId })
    return
  }
  if (row.status !== 'succeeded' || row.refunded_at) holdForReview()
  if (!stripe || !(await payoutsLive())) throw new Error('Donation payments unavailable')
  const original = await stripe.checkout.sessions.retrieve(session)
  const payment = typeof original.payment_intent === 'string' ? original.payment_intent : original.payment_intent?.id
  if (
    original.id !== session ||
    original.metadata?.kind !== 'space_donation' ||
    original.metadata.space_id !== spaceId ||
    original.payment_status !== 'paid' ||
    payment !== intent ||
    original.amount_total !== amount ||
    original.currency !== currency
  )
    holdForReview()
  const history = await stripe.refunds.list({ payment_intent: intent, limit: 100 })
  if (history.has_more !== false || !Array.isArray(history.data) || history.data.length > 1) holdForReview()
  // Preserve the pre-queue key AND request shape. Omitting amount means the entire original
  // charge, including any donor-covered processing fee. Check the returned gross before posting.
  const receipt =
    history.data[0] ??
    (await stripe.refunds.create(
      {
        payment_intent: intent,
        reverse_transfer: true,
        refund_application_fee: true,
        metadata: { kind: 'space_donation', donation_id: donationId, space_id: spaceId },
      },
      { idempotencyKey: giftKey(donationId) },
    ))
  if (receipt.payment_intent !== intent || receipt.amount !== amount || receipt.currency !== currency) holdForReview()
  if (receipt.status === 'pending') throw new Error('Waiting for donation refund confirmation')
  if (receipt.status !== 'succeeded') holdForReview()
  await recordSpaceDonationRefund(intent, { donationId, spaceId })
  const verified = await db()
    .from('space_donations')
    .select('status, refund_ledger_pending')
    .eq('id', donationId)
    .eq('space_id', spaceId)
    .eq('stripe_payment_intent_id', intent)
    .maybeSingle()
  if (verified.error || verified.data?.status !== 'refunded' || verified.data.refund_ledger_pending !== false) {
    throw new Error('Donation refund ledger unavailable')
  }
}

/** The `charge.refunded` shape, matching recordTipRefundFromCharge: only a FULL refund flips the row
 *  (a partial refund leaves the gift recorded and the ledger honest), and the PaymentIntent is what
 *  resolves it back to a donation. No-ops for a charge that is not ours. */
export async function recordSpaceDonationRefundFromCharge(charge: Stripe.Charge): Promise<void> {
  if ((charge.amount_refunded ?? 0) < (charge.amount ?? 0)) return
  const paymentIntentId =
    typeof charge.payment_intent === 'string' ? charge.payment_intent : charge.payment_intent?.id ?? null
  await recordSpaceDonationRefund(paymentIntentId)
}

/**
 * Can this Space actually take a gift right now? The member Donate card asks before it renders a
 * button, so a donor is never handed a control that resolves to a refusal. Same four conditions the
 * checkout enforces (a configured Stripe, the platform payouts switch, an owner who can receive
 * money, a paying account: a plan that clears the payments gate, or an owner who pays for Crew), read here so the surface and the action agree.
 *
 * FAIL-SAFE to false: an unreadable space renders the honest "giving is not open" copy rather than a
 * button that cannot work. Never calls Stripe.
 */
export async function spaceCanTakeDonations(spaceId: string): Promise<boolean> {
  if (!stripe || !spaceId) return false
  if (!(await payoutsLive())) return false
  try {
    const { data } = await db()
      .from('spaces')
      .select('owner_profile_id, plan')
      .eq('id', spaceId)
      .maybeSingle()
    const row = data as { owner_profile_id?: string | null; plan?: string | null } | null
    const ownerId = row?.owner_profile_id ?? null
    if (!ownerId) return false
    // The paying-account rule (ADR-1978), so the Donate card never renders a button the checkout refuses.
    if (!(await spaceMayTakeDonations(spaceId, { plan: row?.plan ?? null, ownerProfileId: ownerId }))) return false
    const status = await getConnectStatus(ownerId)
    return !!status.accountId && status.ready
  } catch {
    return false
  }
}
