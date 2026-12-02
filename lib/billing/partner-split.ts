// THE PARTNER SPLIT (LIVE-2667). MONEY CODE. Server-only.
//
// Owner, 2026-12-02 (project thread "Split membership and course income 50/50"): until January 1,
// what Frequency earns from a Space plan (Business, Collective, Network, Founding Years included)
// and from The Business of Community course splits 50/50, after Stripe's fees, between Daniel
// Tyack and Feargal Walsh, and each half reaches its owner's own payout account as the payment
// comes in.
//
// THE SHAPE. These payments are charged on the PLATFORM account with no transfer (a Space plan is
// Frequency's own revenue), so each half is a Stripe transfer from the platform to a partner's
// Express account, funded by the charge it splits (`source_transaction`).
//
// STRIPE IS THE LEDGER. No table. An in-window payment is TAGGED by writing `partner_split=1` onto
// its PaymentIntent's metadata, and every transfer of its split carries `transfer_group =
// psplit_<payment intent id>`. settlePartnerSplit then works from what Stripe holds, every time:
//
//   target   = floor(net / 2) per partner, where net = the charge's own net (amount less Stripe's
//              fee) less what was refunded, plus the net of any dispute (its withdrawal, its fee,
//              and the reinstatement if the bank later sides with us)
//   paid     = the partner's transfers in the group, less what was reversed on them
//   delta    = target - paid: above 0 transfers the difference, below 0 reverses it
//
// That one rule covers the first payout, a refund (reverse), a chargeback (reverse), a won
// chargeback (top up again), and FEARGAL'S QUEUE: a partner whose account cannot take transfers
// yet is skipped, and the half-hourly reconcile-transfers cron finds every tagged payment and pays
// the moment the account is ready. Running it twice changes nothing; the idempotency keys name the
// state they were computed from, so a retry of the same step is the same Stripe call.
//
// THE CUTOFF. Only a payment created before 2027-01-01T08:00:00Z (Dec 31, 11:59:59 PM Pacific) is
// tagged. After that nothing new joins, and the cron keeps settling the tagged ones (refunds and
// chargebacks) until RECONCILE_UNTIL. PARTNER_SPLIT_PAUSED (envFlag) stops every tag and transfer.

import 'server-only'
import type Stripe from 'stripe'
import { stripe } from '@/lib/billing/stripe'
import { createAdminClient } from '@/lib/supabase/admin'
import { envFlag } from '@/lib/env/string'
import { enqueueEmail, emailShell, EMAIL_INK, EMAIL_MUTED, EMAIL_P } from '@/lib/email'
import { profileAccountEmail } from '@/lib/profiles/account-email'
import { resolveSendGate } from '@/lib/comms/send-gate'
import { formatPriceCents } from '@/lib/commerce/types'
import { log, briefError } from '@/lib/log'

const PARTNER_SPLIT = {
  /** The owner's ask, 2026-12-01 4:14 PM Pacific. No Space plan or course had been paid in Stripe before it. */
  startsAtMs: Date.parse('2026-12-02T00:00:00Z'),
  /** Dec 31 2026, 11:59:59 PM Pacific, as an instant. A payment created at or after this is Frequency's alone. */
  endsAtMs: Date.parse('2027-01-01T08:00:00Z'),
  /** Refunds and chargebacks of in-window payments keep settling until here (chargebacks run to 120 days). */
  reconcileUntilMs: Date.parse('2027-05-15T00:00:00Z'),
  metadataKey: 'partner_split',
  labelKey: 'partner_split_label',
  /** The course checkout (a Stripe Payment Link) carries this metadata so its session is recognised. */
  courseLabel: 'The Business of Community',
  partners: [
    { key: 'daniel', profileId: 'c1d40f58-318b-4c7b-a331-21788d632fc9', name: 'Daniel Tyack' },
    { key: 'feargal', profileId: '61579d99-a450-4e47-9f03-52ff5bb5ed99', name: 'Feargal Walsh' },
  ],
} as const

type PartnerKey = (typeof PARTNER_SPLIT.partners)[number]['key']

function partnerSplitPaused(): boolean {
  return envFlag('PARTNER_SPLIT_PAUSED')
}

/** Whether a payment created at this unix second joins the split. PURE. */
export function inPartnerSplitWindow(createdUnix: number): boolean {
  const ms = createdUnix * 1000
  return ms >= PARTNER_SPLIT.startsAtMs && ms < PARTNER_SPLIT.endsAtMs
}

/** Each partner's share of one payment, in cents. PURE. An odd cent stays on the platform. */
export function partnerShareCents(m: { chargeNetCents: number; refundedCents: number; disputeNetCents: number }): number {
  const net = m.chargeNetCents - m.refundedCents + m.disputeNetCents
  return net > 0 ? Math.floor(net / 2) : 0
}

interface SplitTransfer {
  id: string
  amount: number
  amount_reversed: number
  created: number
}

type PartnerMove =
  | { kind: 'none' }
  | { kind: 'transfer'; cents: number }
  | { kind: 'reverse'; reversals: { transferId: string; cents: number }[] }

/** What one partner is owed against what they hold. PURE. Reversals take from the newest transfer first. */
export function planPartnerMove(targetCents: number, transfers: SplitTransfer[]): PartnerMove {
  const held = transfers.reduce((sum, t) => sum + (t.amount - t.amount_reversed), 0)
  const delta = targetCents - held
  if (delta > 0) return { kind: 'transfer', cents: delta }
  if (delta === 0) return { kind: 'none' }
  let owed = -delta
  const reversals: { transferId: string; cents: number }[] = []
  for (const t of [...transfers].sort((a, b) => b.created - a.created)) {
    if (owed <= 0) break
    const room = t.amount - t.amount_reversed
    if (room <= 0) continue
    const cents = Math.min(room, owed)
    reversals.push({ transferId: t.id, cents })
    owed -= cents
  }
  return { kind: 'reverse', reversals }
}

/** The line each partner reads when their half lands. PURE. No em dashes (CONTENT-VOICE). */
export function partnerPayoutLine(amountLabel: string, label: string | null): string {
  return `Your half just landed: ${amountLabel}${label ? ` from ${label}` : ''}. It goes to your bank on your usual Stripe payout schedule.`
}

const groupOf = (paymentIntentId: string) => `psplit_${paymentIntentId}`

function idOf(x: string | { id: string } | null | undefined): string | null {
  return typeof x === 'string' ? x : x?.id ?? null
}

/** Tag an in-window payment so it splits. Idempotent. Throws on a failed write so the webhook redelivers
 *  (an untagged payment is one the cron can never find). Returns whether the payment is tagged. */
async function tagPartnerSplitPayment(paymentIntentId: string, label: string): Promise<boolean> {
  if (!stripe || partnerSplitPaused()) return false
  const pi = await stripe.paymentIntents.retrieve(paymentIntentId)
  if (pi.status !== 'succeeded' || !inPartnerSplitWindow(pi.created)) return false
  if (pi.metadata?.[PARTNER_SPLIT.metadataKey] === '1') return true
  await stripe.paymentIntents.update(paymentIntentId, {
    metadata: { [PARTNER_SPLIT.metadataKey]: '1', [PARTNER_SPLIT.labelKey]: label.slice(0, 450) },
  })
  log.info('partner_split.tagged', { paymentIntentId, label })
  return true
}

/** The partner's account when it can take a transfer now, else null (their half waits for the cron). */
async function readyAccount(client: Stripe, profileId: string): Promise<string | null> {
  const { data } = await createAdminClient().from('profiles').select('stripe_account_id').eq('id', profileId).maybeSingle()
  const accountId = (data as { stripe_account_id: string | null } | null)?.stripe_account_id ?? null
  if (!accountId) return null
  const account = await client.accounts.retrieve(accountId)
  return account.capabilities?.transfers === 'active' ? accountId : null
}

async function tellPartner(profileId: string, cents: number, currency: string, label: string | null, transferId: string): Promise<void> {
  try {
    const admin = createAdminClient()
    const line = partnerPayoutLine(formatPriceCents(cents, currency), label)
    const { error } = await admin.from('notifications').insert({
      recipient_id: profileId,
      actor_id: null,
      type: 'partner_payout',
      reference_type: 'payment',
      reference_id: transferId,
      body: line,
    })
    if (error) log.warn('partner_split.bell_failed', { transferId, error: error.message })
    const email = await profileAccountEmail(profileId)
    if (!email) return
    if (!(await resolveSendGate(profileId, 'email', 'transactional', { email })).allowed) return
    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'https://frequencylocal.com'
    const href = `${appUrl}/settings/billing#payouts`
    await enqueueEmail(
      {
        to: email,
        subject: `Your half just landed: ${formatPriceCents(cents, currency)}`,
        html: emailShell(
          `\n<p data-fq="fq-p" style="${EMAIL_P}color:${EMAIL_INK};">${escapeHtml(line)}</p>\n<p data-fq="fq-muted" style="${EMAIL_P}color:${EMAIL_MUTED};">Every Space plan and Business of Community payment through December 31 splits 50/50 after fees.</p>\n<p style="${EMAIL_P}color:${EMAIL_INK};"><a href="${href}" style="color:${EMAIL_INK};">See your payouts</a></p>\n`,
        ),
        text: `${line}\n\nEvery Space plan and Business of Community payment through December 31 splits 50/50 after fees.\n\nSee your payouts: ${href}`,
      },
      { dedupeKey: `partner-payout:${transferId}` },
    )
  } catch (err) {
    log.warn('partner_split.notice_failed', { transferId, error: briefError(err) })
  }
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

interface SettleResult {
  paymentIntentId: string
  status: 'settled' | 'not_tagged' | 'no_charge' | 'paused' | 'failed'
  waiting: PartnerKey[]
}

/** Bring one tagged payment's split to its target for every partner. Never throws. */
export async function settlePartnerSplit(paymentIntentId: string): Promise<SettleResult> {
  const out: SettleResult = { paymentIntentId, status: 'settled', waiting: [] }
  if (!stripe) return { ...out, status: 'failed' }
  if (partnerSplitPaused()) return { ...out, status: 'paused' }
  try {
    const pi = await stripe.paymentIntents.retrieve(paymentIntentId, { expand: ['latest_charge.balance_transaction'] })
    if (pi.metadata?.[PARTNER_SPLIT.metadataKey] !== '1') return { ...out, status: 'not_tagged' }
    const charge = typeof pi.latest_charge === 'object' ? pi.latest_charge : null
    const bt = charge && typeof charge.balance_transaction === 'object' ? charge.balance_transaction : null
    if (!charge || !bt || charge.status !== 'succeeded') return { ...out, status: 'no_charge' }

    const disputes = await stripe.disputes.list({ payment_intent: paymentIntentId, limit: 10 })
    const disputeNetCents = disputes.data.reduce(
      (sum, d) => sum + (d.balance_transactions ?? []).reduce((s, t) => s + t.net, 0),
      0,
    )
    const target = partnerShareCents({ chargeNetCents: bt.net, refundedCents: charge.amount_refunded ?? 0, disputeNetCents })
    const label = pi.metadata?.[PARTNER_SPLIT.labelKey] ?? null
    const group = groupOf(paymentIntentId)

    for (const partner of PARTNER_SPLIT.partners) {
      const accountId = await readyAccount(stripe, partner.profileId)
      if (!accountId) {
        out.waiting.push(partner.key)
        continue
      }
      const list = await stripe.transfers.list({ transfer_group: group, destination: accountId, limit: 100 })
      const transfers: SplitTransfer[] = list.data.map((t) => ({ id: t.id, amount: t.amount, amount_reversed: t.amount_reversed, created: t.created }))
      const move = planPartnerMove(target, transfers)
      if (move.kind === 'transfer') {
        const transfer = await stripe.transfers.create(
          {
            amount: move.cents,
            currency: bt.currency,
            destination: accountId,
            source_transaction: charge.id,
            transfer_group: group,
            description: `50/50 split${label ? `: ${label}` : ''}`,
            metadata: { [PARTNER_SPLIT.metadataKey]: '1', payment_intent: paymentIntentId, partner: partner.key },
          },
          { idempotencyKey: `psplit:${paymentIntentId}:${partner.key}:${transfers.length}:${target}` },
        )
        log.info('partner_split.transferred', { paymentIntentId, partner: partner.key, cents: move.cents, transferId: transfer.id })
        await tellPartner(partner.profileId, move.cents, bt.currency, label, transfer.id)
      } else if (move.kind === 'reverse') {
        for (const r of move.reversals) {
          const before = transfers.find((t) => t.id === r.transferId)?.amount_reversed ?? 0
          await stripe.transfers.createReversal(
            r.transferId,
            { amount: r.cents, metadata: { [PARTNER_SPLIT.metadataKey]: '1', payment_intent: paymentIntentId } },
            { idempotencyKey: `psplit-rev:${r.transferId}:${before}:${r.cents}` },
          )
          log.info('partner_split.reversed', { paymentIntentId, partner: partner.key, cents: r.cents, transferId: r.transferId })
        }
      }
    }
    if (out.waiting.length) log.info('partner_split.waiting_for_account', { paymentIntentId, waiting: out.waiting })
    return out
  } catch (err) {
    log.error('partner_split.settle_failed', { paymentIntentId, error: briefError(err) })
    return { ...out, status: 'failed' }
  }
}

/** invoice.paid: a Space plan invoice (first payment, a Founding Year, or a renewal) joins the split. */
export async function partnerSplitFromInvoice(invoice: Stripe.Invoice): Promise<void> {
  if (!stripe || partnerSplitPaused() || !invoice.id || (invoice.amount_paid ?? 0) <= 0) return
  const meta = invoice.parent?.subscription_details?.metadata
  if (meta?.kind !== 'space_plan') return
  const payments = await stripe.invoicePayments.list({ invoice: invoice.id, status: 'paid', limit: 10 })
  const piIds = payments.data.map((p) => idOf(p.payment?.payment_intent)).filter((id): id is string => !!id)
  if (!piIds.length) return
  const label = await spacePlanLabel(meta.space_id ?? null, meta.plan ?? null, meta.founding_year === 'prepay')
  for (const id of piIds) {
    if (await tagPartnerSplitPayment(id, label)) await settlePartnerSplit(id)
  }
}

/** checkout.session.completed / async_payment_succeeded: a course payment (Payment Link metadata partner_split=1). */
export async function partnerSplitFromSession(s: Stripe.Checkout.Session): Promise<void> {
  if (s.mode !== 'payment' || s.payment_status !== 'paid' || s.metadata?.[PARTNER_SPLIT.metadataKey] !== '1') return
  const id = idOf(s.payment_intent)
  if (!id) return
  const label = s.metadata?.[PARTNER_SPLIT.labelKey] || PARTNER_SPLIT.courseLabel
  if (await tagPartnerSplitPayment(id, label)) await settlePartnerSplit(id)
}

/** charge.refunded / charge.dispute.*: re-settle a tagged payment. A charge that is not one is a no-op. */
export async function partnerSplitAfterChargeChange(paymentIntent: string | { id: string } | null | undefined): Promise<void> {
  const id = idOf(paymentIntent)
  if (id) await settlePartnerSplit(id)
}

/** The cron pass: every tagged payment, settled again. Pays a waiting partner once their account is ready. */
export async function reconcilePartnerSplits(opts: { limit: number; nowMs?: number }): Promise<{ checked: number; waiting: number; failed: number }> {
  const result = { checked: 0, waiting: 0, failed: 0 }
  if (!stripe || partnerSplitPaused() || (opts.nowMs ?? Date.now()) > PARTNER_SPLIT.reconcileUntilMs) return result
  const found = await stripe.paymentIntents.search({ query: `metadata['${PARTNER_SPLIT.metadataKey}']:'1'`, limit: Math.min(100, opts.limit) })
  for (const pi of found.data) {
    const r = await settlePartnerSplit(pi.id)
    result.checked += 1
    if (r.waiting.length) result.waiting += 1
    if (r.status === 'failed') result.failed += 1
  }
  return result
}

async function spacePlanLabel(spaceId: string | null, plan: string | null, foundingYear: boolean): Promise<string> {
  const planName = plan ? `${plan.charAt(0).toUpperCase()}${plan.slice(1)}` : 'Space'
  const what = foundingYear ? 'Founding Year' : `${planName} plan`
  if (!spaceId) return `a ${what}`
  const { data } = await createAdminClient().from('spaces').select('name').eq('id', spaceId).maybeSingle()
  const name = (data as { name: string | null } | null)?.name
  return name ? `${name}'s ${what}` : `a ${what}`
}
