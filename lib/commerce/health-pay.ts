import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createAdminClient } from '@/lib/supabase/admin'
import { appUrl } from '@/lib/billing/stripe'
import { receiptEmailFor } from '@/lib/billing/receipt-address'
import { SHIP_TO_COUNTRIES, cartNeedsShipping } from './shipping'
import { liveHealthLineProviders, openHealthLineKeys, type HealthLineProvider } from './providers/accounts'
import { createCharge, fetchCharge } from './providers/opennode'

// THE HEALTH-LINE PAY PAGE'S READS AND ITS ONE WRITE (LIVE-4985). A health-line order is written
// pending by createCommerceCheckout and paid on /orders/pay/<id>: the buyer confirms the address (for
// physical goods) and is handed to the Space's OWN gateway. OpenNode (Bitcoin) today; NMI with LIVE-4984.
//
// Service role, because the pay step writes provider_txn_id and the address on the order, and the
// buyer has no update right on commerce_orders. AUTHORITY: every call names the signed-in buyer and
// reads only an order whose buyer_profile_id is that buyer.

function db(): SupabaseClient {
  return createAdminClient()
}

/** Gateways whose pay step is built here. NMI joins with LIVE-4984. */
const PAYABLE: readonly HealthLineProvider[] = ['opennode']

interface HealthPayOrder {
  id: string
  status: string
  amountCents: number
  currency: string
  spaceName: string | null
  needsShipping: boolean
  lines: { title: string; qty: number; subtotalCents: number }[]
  /** The gateways the buyer may pay with right now. */
  providers: HealthLineProvider[]
}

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
    .in('payment_provider', ['nmi', 'opennode'])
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
      liveHealthLineProviders(order.owner_space_id),
    ])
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
      providers: live.filter((p) => PAYABLE.includes(p)),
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
  if (provider !== 'opennode' || !order.providers.includes('opennode')) {
    return { error: 'That way to pay is not available for this shop right now.' }
  }
  const row = await readOrder(orderId, buyerId)
  if (!row?.owner_space_id) return { error: 'We could not find that order.' }

  let shipping: Record<string, unknown> | null = null
  if (order.needsShipping) {
    const parsed = addressFrom(formData)
    if ('error' in parsed) return { error: parsed.error as string }
    shipping = parsed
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
