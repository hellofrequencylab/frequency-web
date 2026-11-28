// A REFUNDED ORDER OR DONATION TELLS BOTH SIDES (LIVE-2561).
//
// LIVE-2551 made a refunded ticket tell the buyer and the host. The other two sales a Space makes
// still went back in silence: a refunded shop order and a refunded donation changed a row, and the
// buyer learned from their bank while the seller learned from a smaller payout.
//
// Same notice, same rules as ./ticket-refund-notify.ts: an email to whoever paid, and a bell and an
// email to whoever was paid.
//
// ONE NOTICE PER REFUND. Each recorder calls this only for a row it actually flipped to refunded, so
// a redelivered charge.refunded (zero rows the second time) sends nothing, and each email carries a
// dedupe key per sale.
//
// FULL REFUNDS ONLY. A partial refund (a booking policy, a goodwill amount from the Stripe dashboard)
// does not flip the row, so it is not announced from here.
//
// Never throws: the money has already gone back. Server-only. No em or en dashes.
import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { enqueueEmail, emailShell, EMAIL_INK, EMAIL_MUTED, EMAIL_P } from '@/lib/email'
import { resolveSendGate } from '@/lib/comms/send-gate'
import { isSuppressed } from '@/lib/suppression'
import { profileAccountEmail } from '@/lib/profiles/account-email'
import { formatPriceCents } from '@/lib/commerce/types'

export const SALE_REFUND_NOTIFICATION_TYPE = 'sale_refunded'

const BANK_WINDOW = 'Banks usually show it within 5 to 10 business days.'

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** What the person who paid reads. PURE. */
export function payerRefundSentence(c: { kind: 'order' | 'donation'; title: string; amountLabel: string | null }): string {
  const what = c.kind === 'order' ? `Your order for ${c.title}` : `Your donation to ${c.title}`
  const back = c.amountLabel ? `${c.amountLabel} is` : 'The money is'
  return `${what} was refunded. ${back} on its way back to the card you paid with. ${BANK_WINDOW}`
}

/** What the seller reads, in the bell and the email. PURE. */
export function sellerRefundSentence(c: { kind: 'order' | 'donation'; payerName: string | null; title: string; amountLabel: string | null }): string {
  const amount = c.amountLabel ? ` (${c.amountLabel})` : ''
  if (c.kind === 'donation') return `${c.payerName ? `${c.payerName}’s donation` : 'A donation'} to ${c.title} was refunded${amount}`
  return `${c.payerName ? `${c.payerName}’s order` : 'An order'} for ${c.title} was refunded${amount}`
}

type Admin = ReturnType<typeof createAdminClient>

interface RefundedSale {
  kind: 'order' | 'donation'
  id: string
  title: string
  amountLabel: string | null
  payerProfileId: string | null
  guestEmail: string | null
  sellerProfileId: string | null
  spaceSlug: string | null
}

function mail(lines: { text: string; muted?: boolean }[], link: { href: string; label: string }): { html: string; text: string } {
  const html = emailShell(
    `\n${lines
      .map((l) => `<p data-fq="${l.muted ? 'fq-muted' : 'fq-p'}" style="${EMAIL_P}color:${l.muted ? EMAIL_MUTED : EMAIL_INK};">${escapeHtml(l.text)}</p>`)
      .join('\n')}\n<p style="${EMAIL_P}color:${EMAIL_INK};"><a href="${link.href}" style="color:${EMAIL_INK};">${escapeHtml(link.label)}</a></p>\n`,
  )
  return { html, text: `${lines.map((l) => l.text).join('\n\n')}\n\n${link.label}: ${link.href}` }
}

async function nameOf(admin: Admin, profileId: string | null): Promise<string | null> {
  if (!profileId) return null
  const { data } = await admin.from('profiles').select('display_name').eq('id', profileId).maybeSingle()
  return (data as { display_name: string | null } | null)?.display_name ?? null
}

async function spaceOf(admin: Admin, spaceId: string | null): Promise<{ owner: string | null; slug: string | null; name: string | null }> {
  if (!spaceId) return { owner: null, slug: null, name: null }
  const { data } = await admin.from('spaces').select('owner_profile_id, slug, name').eq('id', spaceId).maybeSingle()
  const s = data as { owner_profile_id: string | null; slug: string | null; name: string | null } | null
  return { owner: s?.owner_profile_id ?? null, slug: s?.slug ?? null, name: s?.name ?? null }
}

async function tell(admin: Admin, sale: RefundedSale): Promise<void> {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'https://frequencylocal.com'
  const tag = `${sale.kind}:${sale.id}`

  // ── Whoever paid ─────────────────────────────────────────────────────────────────────────────
  const payerName = await nameOf(admin, sale.payerProfileId)
  try {
    let to: string | null = null
    if (sale.payerProfileId) {
      const email = await profileAccountEmail(sale.payerProfileId)
      if (email && (await resolveSendGate(sale.payerProfileId, 'email', 'transactional', { email })).allowed) to = email
    } else if (sale.guestEmail && !(await isSuppressed(sale.guestEmail))) {
      to = sale.guestEmail
    }
    if (to) {
      const body = mail(
        [{ text: payerName ? `Hi ${payerName},` : 'Hi,' }, { text: payerRefundSentence(sale) }],
        sale.kind === 'order' && sale.payerProfileId
          ? { href: `${appUrl}/orders`, label: 'See your orders' }
          : { href: sale.spaceSlug ? `${appUrl}/spaces/${sale.spaceSlug}` : appUrl, label: sale.spaceSlug ? 'Visit the Space' : 'Open Frequency' },
      )
      await enqueueEmail({ to, subject: `Your refund for ${sale.title}`, ...body }, { dedupeKey: `sale-refund-payer:${tag}` })
    } else {
      console.error('[refunds] refund notice: no address to tell the payer at', { sale: tag })
    }
  } catch (err) {
    console.error('[refunds] refund notice: payer email failed', { sale: tag, err })
  }

  // ── Whoever was paid ─────────────────────────────────────────────────────────────────────────
  if (!sale.sellerProfileId) return
  const line = sellerRefundSentence({ kind: sale.kind, payerName, title: sale.title, amountLabel: sale.amountLabel })
  const { error: bellErr } = await admin.from('notifications').insert({
    recipient_id: sale.sellerProfileId,
    actor_id: null,
    type: SALE_REFUND_NOTIFICATION_TYPE,
    reference_type: sale.spaceSlug ? 'space' : 'order',
    reference_id: sale.spaceSlug ?? sale.id,
    body: line,
  })
  if (bellErr) console.error('[refunds] refund notice: bell insert failed', { sale: tag, error: bellErr.message })
  try {
    const email = await profileAccountEmail(sale.sellerProfileId)
    if (!email) return
    if (!(await resolveSendGate(sale.sellerProfileId, 'email', 'transactional', { email })).allowed) return
    const sellerName = (await nameOf(admin, sale.sellerProfileId)) ?? 'there'
    const body = mail(
      [{ text: `Hi ${sellerName},` }, { text: `${line}. The amount comes out of your payout account.` }],
      sale.spaceSlug
        ? { href: `${appUrl}/spaces/${sale.spaceSlug}/settings/shop?tab=orders`, label: 'See it in your orders' }
        : { href: `${appUrl}/orders`, label: 'See your orders' },
    )
    await enqueueEmail({ to: email, subject: `Refund sent for ${sale.title}`, ...body }, { dedupeKey: `sale-refund-seller:${tag}` })
  } catch (err) {
    console.error('[refunds] refund notice: seller email failed', { sale: tag, err })
  }
}

/** Tell the buyer and the seller that a shop order was refunded in full. Called once per flipped row. */
export async function notifyOrderRefund(orderId: string): Promise<void> {
  try {
    const admin = createAdminClient()
    const { data, error } = await admin
      .from('commerce_orders')
      .select('id, owner_kind, owner_profile_id, owner_space_id, buyer_profile_id, guest_email, amount_cents, currency, commerce_order_items ( title )')
      .eq('id', orderId)
      .maybeSingle()
    const o = data as unknown as {
      id: string
      owner_kind: string | null
      owner_profile_id: string | null
      owner_space_id: string | null
      buyer_profile_id: string | null
      guest_email: string | null
      amount_cents: number | null
      currency: string | null
      commerce_order_items: { title: string | null }[] | null
    } | null
    if (error || !o) {
      console.error('[refunds] refund notice: order unreadable; nobody was told about a refund', { orderId, error: error?.message })
      return
    }
    const items = o.commerce_order_items ?? []
    const first = items[0]?.title ?? 'your order'
    const space = await spaceOf(admin, o.owner_space_id)
    await tell(admin, {
      kind: 'order',
      id: o.id,
      title: items.length > 1 ? `${first} and ${items.length - 1} more` : first,
      amountLabel: typeof o.amount_cents === 'number' && o.amount_cents > 0 ? formatPriceCents(o.amount_cents, o.currency ?? 'usd') : null,
      payerProfileId: o.buyer_profile_id,
      guestEmail: o.guest_email,
      // Frequency's own sales have no seller to tell.
      sellerProfileId: o.owner_kind === 'platform' ? null : o.owner_space_id ? space.owner : o.owner_profile_id,
      spaceSlug: space.slug,
    })
  } catch (err) {
    console.error('[refunds] order refund notice failed', { orderId, err })
  }
}

/** Tell the donor and the Space that a donation was refunded. Called once per flipped row. */
export async function notifyDonationRefund(donationId: string): Promise<void> {
  try {
    const admin = createAdminClient()
    const { data, error } = await admin
      .from('space_donations')
      .select('id, space_id, donor_profile_id, amount_cents, currency')
      .eq('id', donationId)
      .maybeSingle()
    const d = data as unknown as {
      id: string
      space_id: string | null
      donor_profile_id: string | null
      amount_cents: number | null
      currency: string | null
    } | null
    if (error || !d) {
      console.error('[refunds] refund notice: donation unreadable; nobody was told about a refund', { donationId, error: error?.message })
      return
    }
    const space = await spaceOf(admin, d.space_id)
    await tell(admin, {
      kind: 'donation',
      id: d.id,
      title: space.name ?? 'a Space',
      amountLabel: typeof d.amount_cents === 'number' && d.amount_cents > 0 ? formatPriceCents(d.amount_cents, d.currency ?? 'usd') : null,
      payerProfileId: d.donor_profile_id,
      guestEmail: null,
      sellerProfileId: space.owner,
      spaceSlug: space.slug,
    })
  } catch (err) {
    console.error('[refunds] donation refund notice failed', { donationId, err })
  }
}
