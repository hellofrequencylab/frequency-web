import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createAdminClient } from '@/lib/supabase/admin'
import { appUrl } from '@/lib/billing/stripe'
import { receiptEmailFor } from '@/lib/billing/receipt-address'
import { SHIP_TO_COUNTRIES, cartNeedsShipping } from './shipping'
import { liveHealthLineProviders, openHealthLineKeys, paypalMerchantFor, type HealthLineProvider } from './providers/accounts'
import { capturePayPalOrder, createPayPalOrder, paypalBrowserConfig } from './providers/paypal'
import { createCharge, fetchCharge } from './providers/opennode'
import { healthLineFeesOverdue } from './providers/finder-invoice'
import { saleWithToken } from './providers/nmi'
import { settleHealthLineOrder } from './health-settle'
import { envFlag } from '@/lib/env/string'

// THE HEALTH-LINE PAY PAGE'S READS AND ITS ONE WRITE (LIVE-4985). A health-line order is written
// pending by createCommerceCheckout and paid on /orders/pay/<id>: the buyer confirms the address (for
// physical goods) and pays on the Space's OWN gateway: OpenNode (Bitcoin, hosted page) or NMI (card,
// Collect.js fields on this page, a sale from the server, LIVE-4984). An ordinary order the buyer chose to
// pay with PayPal or Venmo (LIVE-4992) is paid here too, on the Space's OWN PayPal account.
//
// Service role, because the pay step writes provider_txn_id and the address on the order, and the
// buyer has no update right on commerce_orders. AUTHORITY: every call names the signed-in buyer and
// reads only an order whose buyer_profile_id is that buyer.

function db(): SupabaseClient {
  return createAdminClient()
}

/** Gateways whose pay step is built here. */
const PAYABLE: readonly HealthLineProvider[] = ['nmi', 'opennode']

/**
 * An in-flight card sale holds the order with `claim:<ms>:<id>`. A claim is never retaken on a timer: a sale
 * NMI did not confirm may still have charged the card, so the claim holds until the webhook binds it or the
 * nightly match (LIVE-4986) reconciles it with NMI.
 */
const TOKEN_RE = /^[A-Za-z0-9-]{8,128}$/

interface HealthPayOrder {
  id: string
  status: string
  amountCents: number
  currency: string
  spaceName: string | null
  needsShipping: boolean
  lines: { title: string; qty: number; subtotalCents: number }[]
  /** The gateways the buyer may pay with right now. */
  providers: PayProvider[]
  /** The Space's PUBLIC NMI tokenization key, for Collect.js. Null when card is not offered. */
  nmiTokenizationKey: string | null
  /** What the PayPal JS SDK needs (all public), when PayPal is offered. */
  paypal: { clientId: string; bnCode: string; merchantId: string } | null
}

type PayProvider = HealthLineProvider | 'paypal'

interface OrderRow {
  id: string
  status: string
  amount_cents: number
  currency: string
  owner_space_id: string | null
  payment_provider: string
  provider_txn_id: string | null
}

async function readOrder(orderId: string, buyerId: string): Promise<OrderRow | null> {
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) return null
  const { data } = await db()
    .from('commerce_orders')
    .select('id, status, amount_cents, currency, owner_space_id, payment_provider, provider_txn_id')
    .eq('id', orderId)
    .eq('buyer_profile_id', buyerId)
    .in('payment_provider', ['nmi', 'opennode', 'paypal'])
    .maybeSingle()
  return (data as OrderRow | null) ?? null
}

export async function loadHealthPayOrder(orderId: string, buyerId: string): Promise<HealthPayOrder | null> {
  try {
    const order = await readOrder(orderId, buyerId)
    if (!order) return null
    const [{ data: items }, { data: space }, live] = await Promise.all([
      db()
        .from('commerce_order_items')
        .select('title, qty, subtotal_cents, product:commerce_products(product_kind)')
        .eq('order_id', order.id),
      db().from('spaces').select('name').eq('id', order.owner_space_id ?? '').maybeSingle(),
      // The rollout switch is the kill switch: off, no health-line gateway is offered or charged, even on
      // an order written while it was on.
      envFlag('HEALTH_LINE_PAYMENTS_ENABLED') ? liveHealthLineProviders(order.owner_space_id) : Promise.resolve([] as HealthLineProvider[]),
    ])
    const isPayPal = order.payment_provider === 'paypal'
    const providers = isPayPal ? [] : live.filter((p) => PAYABLE.includes(p))
    // A PayPal order is paid with PayPal only; a health-line order never with PayPal.
    const merchantId = isPayPal ? await paypalMerchantFor(order.owner_space_id) : null
    const browser = merchantId ? paypalBrowserConfig() : null
    const nmiKeys = providers.includes('nmi') && order.owner_space_id ? await openHealthLineKeys(order.owner_space_id, 'nmi') : null
    // The product join is one row, but the client types it as a list; read either shape.
    type Kind = { product_kind: string | null }
    const rows = ((items ?? []) as unknown as { title: string; qty: number; subtotal_cents: number; product: Kind | Kind[] | null }[]).map((r) => ({
      ...r,
      product: Array.isArray(r.product) ? (r.product[0] ?? null) : r.product,
    }))
    return {
      id: order.id,
      status: order.status,
      amountCents: order.amount_cents,
      currency: order.currency,
      spaceName: (space as { name?: string } | null)?.name ?? null,
      needsShipping: cartNeedsShipping(rows.map((r) => r.product?.product_kind ?? null)),
      lines: rows.map((r) => ({ title: r.title, qty: r.qty, subtotalCents: r.subtotal_cents })),
      // Card needs the signing key too: without it the webhook could not recover a sale the pay step lost.
      providers: isPayPal
        ? browser ? ['paypal'] : []
        : nmiKeys?.tokenizationKey && nmiKeys.signingKey ? providers : providers.filter((p) => p !== 'nmi'),
      nmiTokenizationKey: nmiKeys?.tokenizationKey && nmiKeys.signingKey ? nmiKeys.tokenizationKey : null,
      paypal: browser && merchantId ? { ...browser, merchantId } : null,
    }
  } catch {
    return null
  }
}

function addressFrom(formData: FormData): Record<string, unknown> | { error: string } {
  const f = (k: string) => {
    const v = formData.get(k)
    return typeof v === 'string' ? v.trim().slice(0, 200) : ''
  }
  const country = f('country').toUpperCase()
  const address = {
    name: f('name'),
    address: {
      line1: f('line1'),
      line2: f('line2') || null,
      city: f('city'),
      state: f('state') || null,
      postal_code: f('postal_code'),
      country,
    },
  }
  if (!address.name || !address.address.line1 || !address.address.city || !address.address.postal_code) {
    return { error: 'Add your name and full shipping address.' }
  }
  if (!SHIP_TO_COUNTRIES.includes(country)) return { error: 'This shop does not ship to that country yet.' }
  return address
}

/** Start (or resume) paying a pending health-line order. Returns the gateway page to send the buyer to. */
export async function startHealthLinePayment(
  orderId: string,
  buyerId: string,
  provider: string,
  formData: FormData,
): Promise<{ url: string } | { error: string }> {
  const order = await loadHealthPayOrder(orderId, buyerId)
  if (!order) return { error: 'We could not find that order.' }
  if (order.status !== 'pending') return { error: 'This order is no longer waiting for payment.' }
  if ((provider !== 'opennode' && provider !== 'nmi') || !order.providers.includes(provider)) {
    return { error: 'That way to pay is not available for this shop right now.' }
  }
  const row = await readOrder(orderId, buyerId)
  if (!row?.owner_space_id) return { error: 'We could not find that order.' }
  // LIVE-4986: an overdue finder's fee invoice pauses this Space's health-line payments, an order made
  // before the pause included. A payment that already went through still settles by its webhook.
  if (await healthLineFeesOverdue(row.owner_space_id)) {
    return { error: 'This shop cannot take health-product payments right now. Please check back soon.' }
  }

  let shipping: Record<string, unknown> | null = null
  if (order.needsShipping) {
    const parsed = addressFrom(formData)
    if ('error' in parsed) return { error: parsed.error as string }
    shipping = parsed
  }

  if (provider === 'nmi') return payByCard(order, row, buyerId, shipping, formData)

  if (holdsCardPayment(row)) {
    return { error: 'A card payment for this order is still going through. Check this page again in a few minutes.' }
  }

  const keys = await openHealthLineKeys(row.owner_space_id, 'opennode')
  if (!keys?.apiKey) return { error: 'That way to pay is not available for this shop right now.' }

  // RESUME, never replace, an invoice that can still be paid: a second invoice for one order would
  // leave the first one's payment matching nothing.
  if (row.payment_provider === 'opennode' && row.provider_txn_id) {
    const existing = await fetchCharge(keys.apiKey, row.provider_txn_id)
    if (!existing) return { error: 'Could not reach the Bitcoin checkout. Try again in a minute.' }
    if (existing.status !== 'expired' && existing.status !== 'failed') {
      if (shipping) await db().from('commerce_orders').update({ shipping }).eq('id', row.id).eq('status', 'pending')
      return { url: existing.hostedCheckoutUrl ?? `https://checkout.opennode.com/${existing.id}` }
    }
  }

  const charge = await createCharge(keys.apiKey, {
    amountCents: order.amountCents,
    currency: order.currency,
    orderId: order.id,
    description: `${order.spaceName ?? 'Frequency'} order ${order.id.slice(0, 8).toUpperCase()}`,
    callbackUrl: `${appUrl()}/api/webhooks/opennode`,
    successUrl: `${appUrl()}/orders/pay/${order.id}?paid=1`,
    customerEmail: (await receiptEmailFor(buyerId)) ?? null,
  })
  if (!charge?.hostedCheckoutUrl) return { error: 'Could not start the Bitcoin checkout. Try again in a minute.' }

  // Guarded on the invoice id it replaces, so two clicks at once cannot both attach an invoice.
  const write = db()
    .from('commerce_orders')
    .update({ payment_provider: 'opennode', provider_txn_id: charge.id, ...(shipping ? { shipping } : {}) })
    .eq('id', row.id)
    .eq('status', 'pending')
  const { data: saved, error } = await (row.provider_txn_id
    ? write.eq('provider_txn_id', row.provider_txn_id)
    : write.is('provider_txn_id', null)
  ).select('id')
  if (error || !saved?.length) return { error: 'Could not start the Bitcoin checkout. Try again in a minute.' }
  return { url: charge.hostedCheckoutUrl }
}

/** Any NMI transaction on the order, a claim or a bound sale, owns it: nothing may replace it. */
function holdsCardPayment(row: OrderRow): boolean {
  return row.payment_provider === 'nmi' && !!row.provider_txn_id
}

/** Card: claim the order, run the sale on the Space's own NMI account, then settle it here and now. */
async function payByCard(
  order: HealthPayOrder,
  row: OrderRow,
  buyerId: string,
  shipping: Record<string, unknown> | null,
  formData: FormData,
): Promise<{ url: string } | { error: string }> {
  const token = typeof formData.get('payment_token') === 'string' ? String(formData.get('payment_token')).trim() : ''
  if (!TOKEN_RE.test(token)) return { error: 'Enter your card details, then press Pay.' }

  // A Bitcoin invoice that can still be paid owns the order: two live payments for one order would
  // leave one of them matching nothing.
  if (row.payment_provider === 'opennode' && row.provider_txn_id) {
    const btc = await openHealthLineKeys(row.owner_space_id as string, 'opennode')
    const charge = btc?.apiKey ? await fetchCharge(btc.apiKey, row.provider_txn_id) : null
    if (!charge || (charge.status !== 'expired' && charge.status !== 'failed')) {
      return { error: 'A Bitcoin invoice is open for this order. Pay it there, or wait an hour for it to expire.' }
    }
  }
  if (holdsCardPayment(row)) {
    return row.provider_txn_id?.startsWith('claim:')
      ? { error: 'A card payment for this order is already going through. Check this page again in a few minutes.' }
      : { error: 'This order has a card payment on it already.' }
  }

  const keys = await openHealthLineKeys(row.owner_space_id as string, 'nmi')
  if (!keys?.securityKey) return { error: 'That way to pay is not available for this shop right now.' }

  // CLAIM, guarded on what the order held, so two clicks at once cannot both charge the card.
  const claim = `claim:${Date.now()}:${crypto.randomUUID()}`
  const take = db()
    .from('commerce_orders')
    .update({ payment_provider: 'nmi', provider_txn_id: claim, ...(shipping ? { shipping } : {}) })
    .eq('id', row.id)
    .eq('status', 'pending')
  const { data: claimed, error: claimError } = await (row.provider_txn_id
    ? take.eq('provider_txn_id', row.provider_txn_id)
    : take.is('provider_txn_id', null)
  ).select('id')
  if (claimError || !claimed?.length) return { error: 'Could not start the card payment. Refresh the page and try again.' }

  const email = (await receiptEmailFor(buyerId)) ?? null
  const sale = await saleWithToken(keys.securityKey, {
    amountCents: order.amountCents,
    currency: order.currency,
    orderId: order.id,
    paymentToken: token,
    email,
  })

  if (sale.kind === 'declined') {
    await db().from('commerce_orders').update({ provider_txn_id: null }).eq('id', row.id).eq('provider_txn_id', claim)
    return { error: `Your card was not charged. ${sale.message}` }
  }
  if (sale.kind === 'unknown') {
    // The card may have been charged. The claim stays, so nothing charges it twice; the NMI webhook
    // settles a sale that went through, and the nightly match (LIVE-4986) asks NMI about the rest.
    return { error: 'We could not confirm the card payment. Do not pay again yet: check this page in a few minutes.' }
  }

  const { error: bindError } = await db()
    .from('commerce_orders')
    .update({ provider_txn_id: sale.transactionId })
    .eq('id', row.id)
    .eq('provider_txn_id', claim)
  if (bindError) {
    console.error('[health-pay] approved card sale could not be bound to its order; the webhook will settle it', { orderId: row.id })
    return { url: `${appUrl()}/orders/pay/${row.id}?paid=1` }
  }
  try {
    await settleHealthLineOrder({ orderId: row.id, provider: 'nmi', txnId: sale.transactionId, paidCents: order.amountCents, buyerEmail: email })
  } catch (err) {
    console.error('[health-pay] card sale settled with an error; the webhook will resume it', { orderId: row.id, err })
  }
  return { url: `${appUrl()}/orders/pay/${row.id}?paid=1` }
}

// ── PAYPAL AND VENMO (LIVE-4992) ─────────────────────────────────────────────────────────────────
// The PayPal buttons call these two in turn. createOrder: a PayPal order on the Space's own account, its id
// written on ours. onApprove: capture it, check it is this order's money, settle. Money only moves on our
// capture, and only for the PayPal order the row names, so a stale or second PayPal order can never pay.

/** Start (or resume) a PayPal payment. Returns PayPal's order id for the buttons. */
export async function startPayPalPayment(orderId: string, buyerId: string, formData: FormData): Promise<{ paypalOrderId: string } | { error: string }> {
  const order = await loadHealthPayOrder(orderId, buyerId)
  if (!order) return { error: 'We could not find that order.' }
  if (order.status !== 'pending') return { error: 'This order is no longer waiting for payment.' }
  if (!order.paypal || !order.providers.includes('paypal')) return { error: 'This shop does not take PayPal right now.' }
  const row = await readOrder(orderId, buyerId)
  if (!row || row.payment_provider !== 'paypal') return { error: 'We could not find that order.' }

  let shipping: Record<string, unknown> | null = null
  if (order.needsShipping) {
    const parsed = addressFrom(formData)
    if ('error' in parsed) return { error: parsed.error as string }
    shipping = parsed
  }

  // PayPal-Request-Id is the order id, so a second click resumes the same PayPal order.
  const paypalOrderId = await createPayPalOrder(order.paypal.merchantId, {
    orderId: order.id,
    amountCents: order.amountCents,
    currency: order.currency,
    description: `${order.spaceName ?? 'Frequency'} order ${order.id.slice(0, 8).toUpperCase()}`,
  })
  if (!paypalOrderId) return { error: 'Could not reach PayPal. Try again in a minute.' }

  // Guarded on what the order held, so two clicks at once cannot both attach a PayPal order.
  const write = db()
    .from('commerce_orders')
    .update({ provider_txn_id: paypalOrderId, ...(shipping ? { shipping } : {}) })
    .eq('id', row.id)
    .eq('status', 'pending')
    .eq('payment_provider', 'paypal')
  const { data: saved, error } = await (row.provider_txn_id ? write.eq('provider_txn_id', row.provider_txn_id) : write.is('provider_txn_id', null)).select('id')
  if (error || !saved?.length) return { error: 'Could not start PayPal. Refresh the page and try again.' }
  return { paypalOrderId }
}

/** The buyer approved in PayPal: capture on the Space's account and settle. Returns where to send them. */
export async function finishPayPalPayment(orderId: string, buyerId: string, paypalOrderId: string): Promise<{ url: string } | { error: string }> {
  const row = await readOrder(orderId, buyerId)
  if (!row || row.payment_provider !== 'paypal' || !row.owner_space_id) return { error: 'We could not find that order.' }
  if (row.status !== 'pending') return { url: `${appUrl()}/orders/pay/${row.id}?paid=1` }
  if (!paypalOrderId || row.provider_txn_id !== paypalOrderId) return { error: 'This PayPal payment is not the one on this order. Press the PayPal button again.' }
  const merchantId = await paypalMerchantFor(row.owner_space_id)
  if (!merchantId) return { error: 'This shop does not take PayPal right now. You were not charged.' }

  const result = await capturePayPalOrder(merchantId, paypalOrderId)
  if (result.kind === 'declined') return { error: 'PayPal did not take the payment. You were not charged. Try again, or pick another way to pay in PayPal.' }
  if (result.kind === 'unknown') return { error: 'We could not confirm the PayPal payment. Do not pay again yet: check this page in a few minutes.' }
  const { capture } = result
  if (capture.status === 'PENDING') return { url: `${appUrl()}/orders/pay/${row.id}?paid=1` }
  if (capture.status !== 'COMPLETED') return { error: 'PayPal did not take the payment. You were not charged.' }
  if (capture.orderId !== row.id || capture.amountCents !== row.amount_cents || capture.currency !== row.currency.toLowerCase()) {
    console.error('[health-pay] PayPal capture does not match its order', { orderId: row.id, paypalOrderId })
    return { error: 'We could not confirm the PayPal payment. Do not pay again yet: check this page in a few minutes.' }
  }
  try {
    await settleHealthLineOrder({
      orderId: row.id,
      provider: 'paypal',
      txnId: paypalOrderId,
      paidCents: row.amount_cents,
      buyerEmail: (await receiptEmailFor(buyerId)) ?? null,
    })
  } catch (err) {
    console.error('[health-pay] PayPal capture settled with an error; the webhook will resume it', { orderId: row.id, err })
  }
  return { url: `${appUrl()}/orders/pay/${row.id}?paid=1` }
}
