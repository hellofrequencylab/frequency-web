// A CHARGEBACK IS ANNOUNCED THE MOMENT IT OPENS (LIVE-2552).
//
// When a buyer's bank disputes a charge, Stripe takes the money back from the platform balance at
// once and starts a clock for the reply. Until this module the product heard about a dispute only
// when it CLOSED, and only for a shop order (recordCommerceDisputeClosed): a disputed ticket or
// donation was never mentioned anywhere, and nobody was told while there was still time to answer.
//
// On charge.dispute.created this finds the sale behind the charge (a ticket, a donation or a shop
// order, by its PaymentIntent) and tells two audiences:
//   * STAFF: a bell for every admin and janitor, which opens the payment in the staff finder. The
//     dispute is answered in Stripe, and Frequency's balance is what the bank debited.
//   * THE SELLER: a bell and an email to the Space owner (or the host, or the maker), naming the
//     sale and the amount, so a dispute never arrives as a surprise. When one payment paid several
//     sellers, each is told about their own part only (LIVE-4675). How it ends: ./dispute-closed-notify.ts.
//
// The webhook claims each Stripe event once, so a redelivery tells nobody twice; the email also
// carries a dedupe key per dispute. Nothing is written to the sale: the money outcome is recorded
// when the dispute closes. Never throws. Server-only. No em or en dashes.
import 'server-only'
import type Stripe from 'stripe'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createAdminClient } from '@/lib/supabase/admin'
import { formatPriceCents } from '@/lib/commerce/types'
import { enqueueEmail, emailShell, EMAIL_INK, EMAIL_MUTED, EMAIL_P } from '@/lib/email'
import { resolveSendGate } from '@/lib/comms/send-gate'
import { profileAccountEmail } from '@/lib/profiles/account-email'
import { sellerKey } from '@/lib/commerce/funds-flow'
import { checkoutRefundShares, proportionRefund } from '@/lib/commerce/refund-allocation'

// ONE PAYMENT, SEVERAL SELLERS (LIVE-4675). A cart from more than one seller, and a ticket shared between
// Collaborator Spaces, is one charge. Each seller gets their own share of the disputed amount, worked out exactly
// as the reversal works it out (lib/commerce/refund-allocation.ts), and the name of their own item. Nothing here
// hands one seller another seller's name, item or amount.

export const DISPUTE_NOTIFICATION_TYPE = 'payment_disputed'

type Admin = SupabaseClient

export interface DisputedSeller {
  profileId: string
  spaceSlug: string | null
  /** Their own event, fund or item. */
  title: string
  /** Their share of the disputed amount when others were paid from the same payment; null when it is all theirs. */
  partCents: number | null
  /** Tells two sellers on one payment apart; null when there is one. */
  key: string | null
}

export interface DisputedSale {
  kind: 'ticket' | 'donation' | 'order'
  title: string
  spaceName: string | null
  sellers: DisputedSeller[]
}

export const KIND_WORD: Record<DisputedSale['kind'], string> = { ticket: 'ticket sale', donation: 'donation', order: 'order' }

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

async function spaceOf(admin: Admin, spaceId: string | null): Promise<{ owner: string | null; slug: string | null; name: string | null }> {
  if (!spaceId) return { owner: null, slug: null, name: null }
  const { data } = await admin.from('spaces').select('owner_profile_id, slug, name').eq('id', spaceId).maybeSingle()
  const s = data as { owner_profile_id: string | null; slug: string | null; name: string | null } | null
  return { owner: s?.owner_profile_id ?? null, slug: s?.slug ?? null, name: s?.name ?? null }
}

const alone = (profileId: string | null, spaceSlug: string | null, title: string): DisputedSeller[] =>
  profileId ? [{ profileId, spaceSlug, title, partCents: null, key: null }] : []

interface ItemRow {
  title: string | null
  commerce_products?: { owner_kind: string | null; owner_profile_id: string | null; owner_space_id: string | null } | null
}
interface OrderRow {
  owner_profile_id: string | null
  owner_space_id: string | null
  funds_flow?: string | null
  amount_cents?: number
  metadata?: unknown
  commerce_order_items: ItemRow[] | null
}

/** Each seller on a payment that was shared, with their part of the disputed amount. */
async function sharedSellers(admin: Admin, order: OrderRow, disputedCents: number, eventTitle: string | null): Promise<DisputedSeller[]> {
  const shares = checkoutRefundShares(order.metadata, order.amount_cents ?? 0)
  if (!shares) {
    console.error('[disputes] a shared payment has no readable shares; its sellers are NOT told')
    return []
  }
  const parts = new Map(proportionRefund(disputedCents, shares).map((p) => [p.key, p.refundCents]))
  const out: DisputedSeller[] = []
  for (const raw of (order.metadata as { split: { owner_kind: 'space' | 'profile'; owner_profile_id: string | null; owner_space_id: string | null }[] }).split) {
    const key = sellerKey(raw)
    const partCents = parts.get(key) ?? 0
    if (partCents <= 0) continue
    const space = await spaceOf(admin, raw.owner_space_id)
    const profileId = raw.owner_space_id ? space.owner : raw.owner_profile_id
    if (!profileId) continue
    // An item whose product is gone names nobody: the seller reads "Order", never someone else's item.
    const own = (order.commerce_order_items ?? []).find((i) => {
      const o = i.commerce_products
      return !!o && o.owner_kind === raw.owner_kind && (raw.owner_kind === 'space' ? o.owner_space_id === raw.owner_space_id : o.owner_profile_id === raw.owner_profile_id)
    })
    out.push({ profileId, spaceSlug: space.slug, title: eventTitle ?? own?.title ?? 'Order', partCents, key })
  }
  return out
}

/** The sale a PaymentIntent paid for and who it paid, or null when it is none of ours. */
export async function saleForPaymentIntent(admin: Admin, paymentIntentId: string, disputedCents: number): Promise<DisputedSale | null> {
  const { data: o } = await admin
    .from('commerce_orders')
    .select('owner_profile_id, owner_space_id, funds_flow, amount_cents, metadata, commerce_order_items ( title, commerce_products ( owner_kind, owner_profile_id, owner_space_id ) )')
    .eq('stripe_payment_intent_id', paymentIntentId)
    .limit(1)
    .maybeSingle()
  const order = o as unknown as OrderRow | null
  const shared = order?.funds_flow === 'separate' ? order : null

  const { data: t } = await admin.from('event_tickets').select('event_id').eq('stripe_payment_intent_id', paymentIntentId).limit(1).maybeSingle()
  const ticket = t as { event_id: string } | null
  if (ticket) {
    const { data: e } = await admin.from('events').select('title, host_id, host_space_id, space_id').eq('id', ticket.event_id).maybeSingle()
    const ev = e as { title: string | null; host_id: string | null; host_space_id: string | null; space_id: string | null } | null
    const space = await spaceOf(admin, ev?.host_space_id ?? null)
    const title = ev?.title ?? 'Event'
    return {
      kind: 'ticket',
      title,
      spaceName: space.name,
      sellers: shared
        ? await sharedSellers(admin, shared, disputedCents, title)
        : alone(ev?.host_space_id ? space.owner : ev?.host_id ?? null, space.slug, title),
    }
  }
  const { data: d } = await admin.from('space_donations').select('space_id').eq('stripe_payment_intent_id', paymentIntentId).limit(1).maybeSingle()
  const donation = d as { space_id: string | null } | null
  if (donation) {
    const space = await spaceOf(admin, donation.space_id)
    const title = space.name ?? 'your Space'
    return { kind: 'donation', title, spaceName: space.name, sellers: alone(space.owner, space.slug, title) }
  }
  if (!order) return null
  const space = await spaceOf(admin, order.owner_space_id)
  const title = order.commerce_order_items?.[0]?.title ?? 'Order'
  return {
    kind: 'order',
    title,
    spaceName: space.name,
    sellers: shared
      ? await sharedSellers(admin, shared, disputedCents, null)
      : alone(order.owner_space_id ? space.owner : order.owner_profile_id, space.slug, title),
  }
}

/** What staff read in the bell. PURE. */
export function staffDisputeLine(c: { amountLabel: string; kind: DisputedSale['kind'] | null; title: string | null; spaceName: string | null }): string {
  const what = c.kind && c.title ? `the ${KIND_WORD[c.kind]} "${c.title}"` : 'a charge with no matching sale'
  return `A bank disputed ${c.amountLabel} on ${what}${c.spaceName ? ` (${c.spaceName})` : ''}. Answer it in Stripe before the deadline.`
}

/** What the seller reads. PURE. It says what a loss costs them (LIVE-4671, LIVE-4674): that share comes back out
 *  of their payouts, on an order, a ticket and a gift alike. `part` is a seller who shared the payment with
 *  others: they read their own amount, and that it is a part, and nothing about anyone else. */
export function sellerDisputeLine(c: { amountLabel: string; kind: DisputedSale['kind']; title: string; part?: boolean }): string {
  const loss = ' If the bank sides with the buyer, we take back what you were paid for that amount. We return our fee on it and cover the bank’s dispute fee.'
  const what = c.part
    ? `A buyer’s bank disputed a payment that includes your ${KIND_WORD[c.kind]} "${c.title}". Your part is ${c.amountLabel}.`
    : `A buyer’s bank disputed ${c.amountLabel} on your ${KIND_WORD[c.kind]} "${c.title}".`
  return `${what} Frequency answers the bank. If you have proof the sale was real (a message, a check-in, a delivery), keep it handy in case we ask.${loss}`
}

/** What staff read when a seller's share will not come back. PURE. */
export function stuckReversalLine(amountLabel: string): string {
  return `We lost a ${amountLabel} dispute on a sale and could not take the seller’s share back from their payouts. We keep trying once a day. Open the payment, then check the seller’s balance in Stripe.`
}

async function readStaffIds(admin: Admin, disputeId: string): Promise<string[]> {
  const { data, error } = await admin
    .from('profiles')
    .select('id')
    .eq('is_active', true)
    .in('web_role', ['admin', 'janitor'])
    .limit(50)
  if (error) console.error('[disputes] staff read failed; NO staff bell for a dispute', { disputeId, error: error.message })
  return ((data ?? []) as { id: string }[]).map((p) => p.id)
}

/** Tell staff that a seller's share of a lost chargeback is not coming back (LIVE-4671). True once a bell
 *  is written; false, never a throw, when nobody could be told, so the caller asks again next time. */
export async function notifyDisputeReversalStuck(c: { disputeId: string; paymentIntentId: string | null; disputedCents: number; currency: string }): Promise<boolean> {
  try {
    const admin = createAdminClient()
    const staffIds = await readStaffIds(admin, c.disputeId)
    if (!staffIds.length) return false
    const { error } = await admin.from('notifications').insert(
      staffIds.map((recipient_id) => ({
        recipient_id,
        actor_id: null,
        type: DISPUTE_NOTIFICATION_TYPE,
        reference_type: 'payment',
        reference_id: c.paymentIntentId,
        body: stuckReversalLine(formatPriceCents(c.disputedCents, c.currency)),
      })),
    )
    if (error) console.error('[disputes] stuck reversal bell failed', { disputeId: c.disputeId, error: error.message })
    return !error
  } catch (err) {
    console.error('[disputes] stuck reversal notice failed', { disputeId: c.disputeId, err })
    return false
  }
}

/** A bell and an email to one seller. `bellOnce` keys the bell too, so a repeat writes neither. Never throws,
 *  so one seller who cannot be reached does not keep the next one from hearing. */
export async function tellSeller(
  admin: Admin,
  seller: DisputedSeller,
  c: { line: string; subject: string; note: string; dedupeKey: string; bell: boolean; bellOnce?: boolean },
): Promise<void> {
  const dedupeKey = seller.key ? `${c.dedupeKey}:${seller.key}` : c.dedupeKey
  if (c.bell) {
    const { error } = await admin.from('notifications').insert({
      recipient_id: seller.profileId,
      actor_id: null,
      type: DISPUTE_NOTIFICATION_TYPE,
      reference_type: 'space',
      reference_id: seller.spaceSlug,
      body: c.line,
      ...(c.bellOnce ? { dedupe_key: dedupeKey } : {}),
    })
    if (error && error.code !== '23505') console.error('[disputes] seller bell insert failed', { dedupeKey, error: error.message })
  }
  try {
    const email = await profileAccountEmail(seller.profileId)
    if (!email) return
    if (!(await resolveSendGate(seller.profileId, 'email', 'transactional', { email })).allowed) return
    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'https://frequencylocal.com'
    const href = seller.spaceSlug ? `${appUrl}/spaces/${seller.spaceSlug}/settings/shop?tab=orders` : `${appUrl}/orders`
    await enqueueEmail(
      {
        to: email,
        subject: c.subject,
        html: emailShell(
          `\n<p data-fq="fq-p" style="${EMAIL_P}color:${EMAIL_INK};">${escapeHtml(c.line)}</p>\n<p data-fq="fq-muted" style="${EMAIL_P}color:${EMAIL_MUTED};">${escapeHtml(c.note)}</p>\n<p style="${EMAIL_P}color:${EMAIL_INK};"><a href="${href}" style="color:${EMAIL_INK};">See your orders</a></p>\n`,
        ),
        text: `${c.line}\n\n${c.note}\n\nSee your orders: ${href}`,
      },
      { dedupeKey },
    )
  } catch (err) {
    console.error('[disputes] seller email failed', { dedupeKey, err })
  }
}

/** Tell staff and the seller that a bank opened a dispute. Called once per charge.dispute.created. */
export async function notifyChargeDisputeOpened(dispute: Stripe.Dispute): Promise<void> {
  try {
    const paymentIntentId =
      typeof dispute.payment_intent === 'string' ? dispute.payment_intent : dispute.payment_intent?.id ?? null
    const admin = createAdminClient()
    const amountLabel = formatPriceCents(Math.max(0, dispute.amount ?? 0), dispute.currency ?? 'usd')
    const sale = paymentIntentId ? await saleForPaymentIntent(admin, paymentIntentId, Math.max(0, dispute.amount ?? 0)) : null

    // ── Staff. Every dispute, matched or not: the platform balance is what the bank debited. ──
    const staffIds = await readStaffIds(admin, dispute.id)
    if (staffIds.length) {
      const body = staffDisputeLine({ amountLabel, kind: sale?.kind ?? null, title: sale?.title ?? null, spaceName: sale?.spaceName ?? null })
      const { error } = await admin.from('notifications').insert(
        staffIds.map((recipient_id) => ({
          recipient_id,
          actor_id: null,
          type: DISPUTE_NOTIFICATION_TYPE,
          reference_type: 'payment',
          reference_id: paymentIntentId,
          body,
        })),
      )
      if (error) console.error('[disputes] staff bell insert failed', { disputeId: dispute.id, error: error.message })
    } else {
      console.error('[disputes] AN OPEN DISPUTE HAS NO STAFF TO TELL. Answer it in Stripe.', { disputeId: dispute.id, paymentIntentId })
    }

    // ── The seller, when the charge is a sale of theirs. No second bell for one already on the staff bell. ──
    for (const seller of sale?.sellers ?? []) {
      const amount = seller.partCents == null ? amountLabel : formatPriceCents(seller.partCents, dispute.currency ?? 'usd')
      await tellSeller(admin, seller, {
        line: sellerDisputeLine({ amountLabel: amount, kind: sale!.kind, title: seller.title, part: seller.partCents != null }),
        subject: `A buyer’s bank disputed a ${amount} charge`,
        note: 'A dispute is the buyer asking their bank for the money back. The bank decides, usually within a few weeks, and we will tell you how it ends.',
        dedupeKey: `dispute-opened-seller:${dispute.id}`,
        bell: !staffIds.includes(seller.profileId),
      })
    }
  } catch (err) {
    console.error('[disputes] open-dispute notice failed', { disputeId: dispute?.id, err })
  }
}
