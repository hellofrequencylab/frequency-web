// THE PARTNER SPLIT, RETIRED (LIVE-3159, owner 2026-12-08). MONEY CODE. Server-only.
//
// History: from 2026-12-02 (LIVE-2667) Space plan and Business of Community income split 50/50 between
// Daniel Tyack and Feargal Walsh. Owner, 2026-12-08: "Turn off the split and don't have Feargal in there",
// and the half held back for Feargal on Jack up The Vibe's Founding Year goes to Daniel Tyack instead.
//
// WHAT IS LEFT. Nothing new is ever tagged: no webhook tags a payment, so no new payment splits. Feargal is
// not a payee anywhere, so no transfer can reach him. A payment tagged while the split ran (PaymentIntent
// metadata partner_split=1, transfers in transfer_group psplit_<payment intent id>) now pays its WHOLE net
// to Daniel's payout account:
//
//   target   = net, where net = the charge's own net (amount less Stripe's fee) less what was refunded,
//              plus the net of any dispute
//   paid     = Daniel's transfers in the group, less what was reversed on them
//   delta    = target - paid: above 0 transfers the difference, below 0 reverses it
//
// So the reconcile-transfers cron tops Daniel up to the full net, and a refund or chargeback on a tagged
// payment still takes its money back. PARTNER_SPLIT_PAUSED (envFlag) stops every transfer.

import 'server-only'
import type Stripe from 'stripe'
import { stripe } from '@/lib/billing/stripe'
import { createAdminClient } from '@/lib/supabase/admin'
import { envFlag } from '@/lib/env/string'
import { enqueueEmail, emailShell, EMAIL_INK, EMAIL_P } from '@/lib/email'
import { profileAccountEmail } from '@/lib/profiles/account-email'
import { resolveSendGate } from '@/lib/comms/send-gate'
import { formatPriceCents } from '@/lib/commerce/types'
import { log, briefError } from '@/lib/log'
import { STARTUP_SPLIT } from '@/lib/billing/startup-split-core'

const PARTNER_SPLIT = {
  /** Refunds and chargebacks of tagged payments keep settling until here (chargebacks run to 120 days). */
  reconcileUntilMs: Date.parse('2027-05-15T00:00:00Z'),
  metadataKey: 'partner_split',
  labelKey: 'partner_split_label',
  /** The only payee. Owner 2026-12-08: Feargal is out of the split entirely. */
  partners: [{ key: 'daniel', profileId: 'c1d40f58-318b-4c7b-a331-21788d632fc9', name: 'Daniel Tyack' }],
} as const

type PartnerKey = (typeof PARTNER_SPLIT.partners)[number]['key']

function partnerSplitPaused(): boolean {
  return envFlag('PARTNER_SPLIT_PAUSED')
}

/** The payee's share of one tagged payment, in cents: all of its net. PURE. */
export function partnerShareCents(m: { chargeNetCents: number; refundedCents: number; disputeNetCents: number }): number {
  const net = m.chargeNetCents - m.refundedCents + m.disputeNetCents
  return net > 0 ? net : 0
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

/** The line the payee reads when a payout lands. PURE. No em dashes (CONTENT-VOICE). */
export function partnerPayoutLine(amountLabel: string, label: string | null): string {
  return `A payout just landed: ${amountLabel}${label ? ` from ${label}` : ''}. It goes to your bank on your usual Stripe payout schedule.`
}

const groupOf = (paymentIntentId: string) => `psplit_${paymentIntentId}`

function idOf(x: string | { id: string } | null | undefined): string | null {
  return typeof x === 'string' ? x : x?.id ?? null
}

/** The payee's account when it can take a transfer now, else null (the cron tries again). */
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
        subject: `A payout just landed: ${formatPriceCents(cents, currency)}`,
        html: emailShell(
          `\n<p data-fq="fq-p" style="${EMAIL_P}color:${EMAIL_INK};">${escapeHtml(line)}</p>\n<p style="${EMAIL_P}color:${EMAIL_INK};"><a href="${href}" style="color:${EMAIL_INK};">See your payouts</a></p>\n`,
        ),
        text: `${line}\n\nSee your payouts: ${href}`,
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
    // LIVE-3870: a payment from the start-up split's start on belongs to that split (50/50 Daniel and Emily),
    // even if an old payment link still stamps partner_split=1 on it. This split never pays it.
    if (pi.created * 1000 >= STARTUP_SPLIT.startsAtMs) return { ...out, status: 'not_tagged' }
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
            description: `Payout${label ? `: ${label}` : ''}`,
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

/** charge.refunded / charge.dispute.*: re-settle a tagged payment. A charge that is not one is a no-op. */
export async function partnerSplitAfterChargeChange(paymentIntent: string | { id: string } | null | undefined): Promise<void> {
  const id = idOf(paymentIntent)
  if (id) await settlePartnerSplit(id)
}

/** The cron pass: every tagged payment, settled again, so each pays its full net to Daniel's account. */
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
