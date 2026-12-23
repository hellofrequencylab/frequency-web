import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { readDelivery } from './delivery'
import { salesRange } from './orders-view'

// A buyer can recover a digital delivery from their paid order. No gift codes, guest orders,
// checkout sessions, storage tokens or URLs are serialized into the library.
// The session must be able to see all three rows. A paid order does not override product
// visibility. In particular, a withdrawn product is recovered only through the original receipt.
function purchases(db: Awaited<ReturnType<typeof createClient>>, profileId: string) {
  return db
    .from('commerce_order_items')
    .select('id, title, created_at, order_id, commerce_orders!inner(buyer_profile_id, status, refunded_at), commerce_products!inner(product_kind, status, metadata)')
    .eq('commerce_orders.buyer_profile_id', profileId)
    .in('commerce_orders.status', ['paid', 'fulfilled'])
    .is('commerce_orders.refunded_at', null)
    .eq('commerce_products.product_kind', 'digital')
}

interface Purchase {
  id: string
  title: string
  order_id: string
  created_at: string
  commerce_orders: { buyer_profile_id: string | null; status: string; refunded_at: string | null } | null
  commerce_products: { product_kind: string; status: string; metadata: unknown } | null
}

function resolvePurchase(item: Purchase, profileId: string) {
  const order = item.commerce_orders
  const product = item.commerce_products
  if (!profileId || !order || order.buyer_profile_id !== profileId || order.refunded_at !== null ||
      !['paid', 'fulfilled'].includes(order.status) || product?.product_kind !== 'digital') return null
  const delivery = readDelivery('digital', product.metadata)
  if (!delivery || delivery.mode === 'gift_card' || delivery.mode === 'ship') return null
  const url = delivery.url ? new URL(delivery.url) : null
  const available = ['active', 'sold_out'].includes(product.status) && url?.protocol === 'https:' && !url.username && !url.password
  return {
    card: {
      id: item.id, title: item.title, mode: delivery.mode, date: item.created_at,
      order: item.order_id.slice(0, 8), host: available ? url.host : null,
    },
    url: available ? url.href : null,
  }
}

export async function listBuyerDownloads(profileId: string, page: number) {
  if (!profileId) return null
  const { start, end } = salesRange(page)
  try {
    const { data, error } = await purchases(await createClient(), profileId)
      .order('created_at', { ascending: false }).order('id', { ascending: false })
      .range(start, end)
    if (error || !data) return null
    const cards = data.slice(0, end - start).flatMap((row) => {
      const purchase = resolvePurchase(row, profileId)
      return purchase ? [purchase.card] : []
    })
    return { cards, more: data.length > end - start }
  } catch {
    return null
  }
}

/** Re-check the paid line and displayed destination when opened, including after a refund. */
export async function buyerDownloadUrl(profileId: string, itemId: string, expectedHost: string) {
  if (!profileId || typeof itemId !== 'string' || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(itemId) || !expectedHost) return null
  try {
    const { data, error } = await purchases(await createClient(), profileId).eq('id', itemId).maybeSingle()
    if (error || !data || data.id !== itemId) return null
    const purchase = resolvePurchase(data, profileId)
    return purchase?.card.host === expectedHost ? purchase.url : null
  } catch {
    return null
  }
}
