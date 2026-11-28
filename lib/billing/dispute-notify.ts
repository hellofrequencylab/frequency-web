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
//     sale and the amount, so a dispute never arrives as a surprise.
//
// The webhook claims each Stripe event once, so a redelivery tells nobody twice; the email also
// carries a dedupe key per dispute. Nothing is written to the sale: the money outcome is recorded
// when the dispute closes. Never throws. Server-only. No em or en dashes.
import 'server-only'
import type Stripe from 'stripe'
import { createAdminClient } from '@/lib/supabase/admin'
import { enqueueEmail, emailShell, EMAIL_INK, EMAIL_MUTED, EMAIL_P } from '@/lib/email'
import { resolveSendGate } from '@/lib/comms/send-gate'
import { profileAccountEmail } from '@/lib/profiles/account-email'
import { formatPriceCents } from '@/lib/commerce/types'

export const DISPUTE_NOTIFICATION_TYPE = 'payment_disputed'

interface DisputedSale {
  kind: 'ticket' | 'donation' | 'order'
  title: string
  sellerProfileId: string | null
  spaceSlug: string | null
  spaceName: string | null
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

const KIND_WORD: Record<DisputedSale['kind'], string> = { ticket: 'ticket sale', donation: 'donation', order: 'order' }

/** What staff read in the bell. PURE. */
export function staffDisputeLine(c: { amountLabel: string; kind: DisputedSale['kind'] | null; title: string | null; spaceName: string | null }): string {
  const what = c.kind && c.title ? `the ${KIND_WORD[c.kind]} "${c.title}"` : 'a charge with no matching sale'
  return `A bank disputed ${c.amountLabel} on ${what}${c.spaceName ? ` (${c.spaceName})` : ''}. Answer it in Stripe before the deadline.`
}

/** What the seller reads. PURE. */
export function sellerDisputeLine(c: { amountLabel: string; kind: DisputedSale['kind']; title: string }): string {
  return `A buyer’s bank disputed ${c.amountLabel} on your ${KIND_WORD[c.kind]} "${c.title}". Frequency answers the bank. If you have proof the sale was real (a message, a check-in, a delivery), keep it handy in case we ask.`
}

type Admin = ReturnType<typeof createAdminClient>

async function spaceOf(admin: Admin, spaceId: string | null): Promise<{ owner: string | null; slug: string | null; name: string | null }> {
  if (!spaceId) return { owner: null, slug: null, name: null }
  const { data } = await admin.from('spaces').select('owner_profile_id, slug, name').eq('id', spaceId).maybeSingle()
  const s = data as { owner_profile_id: string | null; slug: string | null; name: string | null } | null
  return { owner: s?.owner_profile_id ?? null, slug: s?.slug ?? null, name: s?.name ?? null }
}

/** The sale a PaymentIntent paid for, or null when it is none of ours. */
async function saleForPaymentIntent(admin: Admin, paymentIntentId: string): Promise<DisputedSale | null> {
  const { data: t } = await admin.from('event_tickets').select('event_id').eq('stripe_payment_intent_id', paymentIntentId).limit(1).maybeSingle()
  const ticket = t as { event_id: string } | null
  if (ticket) {
    const { data: e } = await admin.from('events').select('title, host_id, host_space_id, space_id').eq('id', ticket.event_id).maybeSingle()
    const ev = e as { title: string | null; host_id: string | null; host_space_id: string | null; space_id: string | null } | null
    const space = await spaceOf(admin, ev?.host_space_id ?? null)
    return {
      kind: 'ticket',
      title: ev?.title ?? 'Event',
      sellerProfileId: ev?.host_space_id ? space.owner : ev?.host_id ?? null,
      spaceSlug: space.slug,
      spaceName: space.name,
    }
  }
  const { data: d } = await admin.from('space_donations').select('space_id').eq('stripe_payment_intent_id', paymentIntentId).limit(1).maybeSingle()
  const donation = d as { space_id: string | null } | null
  if (donation) {
    const space = await spaceOf(admin, donation.space_id)
    return { kind: 'donation', title: space.name ?? 'your Space', sellerProfileId: space.owner, spaceSlug: space.slug, spaceName: space.name }
  }
  const { data: o } = await admin
    .from('commerce_orders')
    .select('owner_profile_id, owner_space_id, commerce_order_items ( title )')
    .eq('stripe_payment_intent_id', paymentIntentId)
    .limit(1)
    .maybeSingle()
  const order = o as unknown as { owner_profile_id: string | null; owner_space_id: string | null; commerce_order_items: { title: string | null }[] | null } | null
  if (order) {
    const space = await spaceOf(admin, order.owner_space_id)
    return {
      kind: 'order',
      title: order.commerce_order_items?.[0]?.title ?? 'Order',
      sellerProfileId: order.owner_space_id ? space.owner : order.owner_profile_id,
      spaceSlug: space.slug,
      spaceName: space.name,
    }
  }
  return null
}

/** Tell staff and the seller that a bank opened a dispute. Called once per charge.dispute.created. */
export async function notifyChargeDisputeOpened(dispute: Stripe.Dispute): Promise<void> {
  try {
    const paymentIntentId =
      typeof dispute.payment_intent === 'string' ? dispute.payment_intent : dispute.payment_intent?.id ?? null
    const admin = createAdminClient()
    const amountLabel = formatPriceCents(Math.max(0, dispute.amount ?? 0), dispute.currency ?? 'usd')
    const sale = paymentIntentId ? await saleForPaymentIntent(admin, paymentIntentId) : null

    // ── Staff. Every dispute, matched or not: the platform balance is what the bank debited. ──
    const { data: staff, error: staffErr } = await admin
      .from('profiles')
      .select('id')
      .eq('is_active', true)
      .in('web_role', ['admin', 'janitor'])
      .limit(50)
    if (staffErr) console.error('[disputes] staff read failed; NO staff bell for an open dispute', { disputeId: dispute.id, error: staffErr.message })
    const staffIds = ((staff ?? []) as { id: string }[]).map((p) => p.id)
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

    // ── The seller, when the charge is a sale of theirs and they are not already on the staff bell. ──
    if (!sale?.sellerProfileId) return
    const line = sellerDisputeLine({ amountLabel, kind: sale.kind, title: sale.title })
    if (!staffIds.includes(sale.sellerProfileId)) {
      const { error } = await admin.from('notifications').insert({
        recipient_id: sale.sellerProfileId,
        actor_id: null,
        type: DISPUTE_NOTIFICATION_TYPE,
        reference_type: 'space',
        reference_id: sale.spaceSlug,
        body: line,
      })
      if (error) console.error('[disputes] seller bell insert failed', { disputeId: dispute.id, error: error.message })
    }
    const email = await profileAccountEmail(sale.sellerProfileId)
    if (!email) return
    if (!(await resolveSendGate(sale.sellerProfileId, 'email', 'transactional', { email })).allowed) return
    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'https://frequencylocal.com'
    const href = sale.spaceSlug ? `${appUrl}/spaces/${sale.spaceSlug}/settings/shop?tab=orders` : `${appUrl}/orders`
    const note = 'A dispute is the buyer asking their bank for the money back. The bank decides, usually within a few weeks, and we will tell you how it ends.'
    await enqueueEmail(
      {
        to: email,
        subject: `A buyer’s bank disputed a ${amountLabel} charge`,
        html: emailShell(
          `\n<p data-fq="fq-p" style="${EMAIL_P}color:${EMAIL_INK};">${escapeHtml(line)}</p>\n<p data-fq="fq-muted" style="${EMAIL_P}color:${EMAIL_MUTED};">${escapeHtml(note)}</p>\n<p style="${EMAIL_P}color:${EMAIL_INK};"><a href="${href}" style="color:${EMAIL_INK};">See your orders</a></p>\n`,
        ),
        text: `${line}\n\n${note}\n\nSee your orders: ${href}`,
      },
      { dedupeKey: `dispute-opened-seller:${dispute.id}` },
    )
  } catch (err) {
    console.error('[disputes] open-dispute notice failed', { disputeId: dispute?.id, err })
  }
}
