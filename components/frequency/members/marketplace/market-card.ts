// A MARKET ITEM AS A CARD (design_handoff_marketplace_redesign §3.1). PURE: the page reads the facts
// (ratings, seller marks, sellers, checkout verdicts) and this turns one listing into the fields the
// grid draws. The rules, first match wins:
//
//   tag     Sold out · Only N left (stock under 10, live dot) · Founding · Verified
//   action  Sold out (outline) · Message to buy (outline, inquiry or contact pricing) ·
//           Get tickets · Book · Buy (accent). The pill never carries a number (requirement 8).
//   reason  derived only: the delivery promise, a service's cancellation window. Omitted otherwise.

import { priceLabel } from '@/components/marketplace/product-card'
import { DELIVERY_PROMISE, readDelivery } from '@/lib/commerce/delivery'
import { marketGroupForKind, type MarketItem, type ServiceConfig } from '@/lib/commerce/types'
import type { ProductRating } from '@/lib/commerce/reviews'
import type { MarketSeller } from '@/lib/commerce/market-cards'
import type { FqGridItem } from './item-grid'

const SINGULAR = { products: 'Product', services: 'Service', tickets: 'Ticket' } as const

export interface MarketCardContext {
  ratings: Map<string, ProductRating>
  verified: Map<string, boolean>
  founding: Map<string, boolean>
  sellers: Map<string, MarketSeller>
  checkout: Map<string, boolean>
  /** "Product · Home" by default; the Store passes "Frequency Store". */
  kickerLead?: string
  hrefBase?: string
}

/** "Fri, Dec 12 · 7 PM" from an event start stored as Pacific wall clock in UTC parts. */
export function ticketWhen(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const day = d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).replace(':00', '')
  return `${day} · ${time}`
}

export function ticketDate(iso: string): { day: string; month: string } | null {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  return { day: String(d.getUTCDate()), month: d.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }) }
}

/** Where a card opens. A projected ticket opens its Marketplace event page, where tickets are bought
 *  (Daniel's ruling 2026-12-07); a listing opens /market/<id> (or the Store's own path). */
export function marketHrefFor(p: Pick<MarketItem, 'id' | 'href' | 'projected'>, base = '/market'): string {
  const event = p.projected && p.href ? /^\/events\/([^/?#]+)/.exec(p.href) : null
  if (event) return `/market/events/${event[1]}`
  return p.href ?? `${base}/${p.id}`
}

export function marketCard(p: MarketItem, ctx: MarketCardContext): FqGridItem {
  const group = marketGroupForKind(p.productKind)
  const svc = ((p.metadata as Record<string, unknown>)?.service ?? {}) as ServiceConfig
  const soldOut = p.status === 'sold_out' || p.stock === 0
  const contact = svc.priceModel === 'contact'
  const checksOut = (p.projected || (ctx.checkout.get(p.id) ?? false)) && !contact
  const r = ctx.ratings.get(p.id)
  const lowStock = !soldOut && p.stock != null && p.stock > 0 && p.stock < 10

  // Whole dollars read as "$34", not "$34.00" (design §3.1).
  let price = priceLabel(p).replace(/\.00\b/g, '')
  if (contact) price = 'On request'
  if (svc.priceModel === 'choose') price = 'You choose'

  const tag = soldOut
    ? 'Sold out'
    : lowStock
      ? `Only ${p.stock} left`
      : ctx.founding.get(p.id)
        ? 'Founding'
        : ctx.verified.get(p.id)
          ? 'Verified'
          : null

  const [cta, tone]: [string, 'pa' | 'out'] = soldOut
    ? ['Sold out', 'out']
    : !checksOut
      ? ['Message to buy', 'out']
      : group === 'tickets'
        ? ['Get tickets', 'pa']
        : group === 'services'
          ? ['Book', 'pa']
          : ['Buy', 'pa']

  const delivery = group === 'products' ? readDelivery(p.productKind, p.metadata) : null
  const why = svc.cancellationWindowHours
    ? `Free cancellation up to ${svc.cancellationWindowHours} hours before.`
    : delivery
      ? DELIVERY_PROMISE[delivery.mode]
      : null

  const kicker = p.projected
    ? ticketWhen(p.createdAt)
    : [ctx.kickerLead ?? SINGULAR[group], p.category].filter(Boolean).join(' · ')

  const sub = [
    r && r.count > 0 ? `★ ${r.average.toFixed(1)} (${r.count})` : null,
    p.condition === 'used' ? 'Used' : p.condition === 'new' && group === 'products' && !ctx.kickerLead ? 'New' : null,
  ]
    .filter(Boolean)
    .join(' · ')

  const seller = p.projected ? (p.category ? { name: p.category, avatar: null } : null) : (ctx.sellers.get(p.id) ?? null)

  return {
    id: p.id,
    href: marketHrefFor(p, ctx.hrefBase),
    title: p.title,
    price,
    priceNote:
      group === 'services' && checksOut && /\$/.test(price)
        ? 'a session'
        : group === 'tickets' && /\$/.test(price)
          ? 'all in'
          : null,
    sub: sub || null,
    image: p.images[0] ?? null,
    text: `${p.title} ${p.description ?? ''} ${p.category ?? ''} ${seller?.name ?? ''}`,
    cta,
    tone,
    tag,
    live: lowStock,
    kicker: kicker || null,
    why,
    seller,
    square: group === 'products',
    soldOut,
    about: p.description ? p.description.slice(0, 320) : null,
    date: p.projected ? ticketDate(p.createdAt) : null,
    category: p.projected ? null : p.category,
    cents: p.priceCents,
    at: p.createdAt ?? null,
  }
}
