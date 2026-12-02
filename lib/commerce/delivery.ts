// HOW A PRODUCT REACHES THE BUYER (SCAN-1460). PURE: no IO, no imports beyond types.
//
// One product row, four ways to hand it over. `product_kind` already says physical or digital; the
// detail of a digital hand-over (the file, the link, the gift value) lives under
// `commerce_products.metadata.delivery`, so no column and no migration is needed:
//
//   ship       a physical good that ships or is picked up (product_kind 'physical')
//   download   a file the buyer downloads after paying (product_kind 'digital')
//   link       a page the buyer is sent to after paying: a course, a booking page, a private video
//   gift_card  a code worth the price paid, honored by the seller (product_kind 'digital')
//
// A service, booking, ticket or Journey has its own hand-over and never carries `delivery`.
// Everything here is total: a malformed stored value reads as the honest default for its kind.

import type { ProductKind } from './types'

export type DeliveryMode = 'ship' | 'download' | 'link' | 'gift_card'

export interface ProductDelivery {
  mode: DeliveryMode
  /** download / link: where the buyer goes once paid. Never shown before payment. */
  url?: string
  /** link: the button words on the confirmation, e.g. "Open the course". */
  label?: string
  /** Any mode: a short note shown with the confirmation and in the receipt. */
  note?: string
}

/** The seller-facing choices, in the order the form lists them. */
export const DELIVERY_MODES: readonly DeliveryMode[] = ['ship', 'download', 'gift_card', 'link']

export const DELIVERY_LABEL: Record<DeliveryMode, string> = {
  ship: 'Physical product',
  download: 'Download',
  gift_card: 'Gift card',
  link: 'Link after purchase',
}

/** One line under the choice, saying what the buyer gets. */
export const DELIVERY_HINT: Record<DeliveryMode, string> = {
  ship: 'You ship it or hand it over. Buyers add an address at checkout.',
  download: 'Buyers get a download link the moment they pay.',
  gift_card: 'Buyers get a gift card code by email, worth what they paid. You honor it.',
  link: 'Buyers are sent to a page you choose the moment they pay.',
}

/** The buyer-facing promise on the product page. */
export const DELIVERY_PROMISE: Record<DeliveryMode, string> = {
  ship: 'Ships or hands over from the seller.',
  download: 'Instant download after you pay.',
  gift_card: 'Gift card code sent by email after you pay.',
  link: 'You get access the moment you pay.',
}

const URL_MAX = 2000
const LABEL_MAX = 60
const NOTE_MAX = 500

/** An http(s) URL, trimmed, or null. Refuses javascript:, data: and anything unparseable. PURE. */
export function safeDeliveryUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const s = raw.trim()
  if (!s || s.length > URL_MAX) return null
  try {
    const u = new URL(s)
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null
  } catch {
    return null
  }
}

function clip(raw: unknown, max: number): string | undefined {
  if (typeof raw !== 'string') return undefined
  const s = raw.trim().slice(0, max)
  return s || undefined
}

function isMode(v: unknown): v is DeliveryMode {
  return typeof v === 'string' && (DELIVERY_MODES as readonly string[]).includes(v)
}

/**
 * Clean a delivery value from a form or a stored row. Unknown modes fall back to `ship`; a download or
 * link without a usable URL keeps its mode with no URL (the form flags it, the page never shows one).
 * PURE.
 */
export function sanitizeDelivery(raw: unknown): ProductDelivery {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const mode: DeliveryMode = isMode(r.mode) ? r.mode : 'ship'
  const out: ProductDelivery = { mode }
  if (mode === 'download' || mode === 'link') {
    const url = safeDeliveryUrl(r.url)
    if (url) out.url = url
  }
  if (mode === 'link') {
    const label = clip(r.label, LABEL_MAX)
    if (label) out.label = label
  }
  const note = clip(r.note, NOTE_MAX)
  if (note) out.note = note
  return out
}

/** The product_kind a delivery mode is stored under. PURE. */
export function productKindForDelivery(mode: DeliveryMode): ProductKind {
  return mode === 'ship' ? 'physical' : 'digital'
}

/**
 * Read a product's delivery. A row with no stored value reads from its kind: physical ships, digital
 * downloads. Returns null for kinds that are not shipped or sent (service, booking, ticket, journey).
 * PURE.
 */
export function readDelivery(productKind: ProductKind, metadata: unknown): ProductDelivery | null {
  if (productKind !== 'physical' && productKind !== 'digital') return null
  const stored = metadata && typeof metadata === 'object' ? (metadata as Record<string, unknown>).delivery : undefined
  if (stored && typeof stored === 'object') {
    const d = sanitizeDelivery(stored)
    // The kind is the truth for physical vs not: a stored 'ship' on a digital row reads as a download.
    if (productKind === 'physical') return { ...d, mode: 'ship', url: undefined, label: undefined }
    return d.mode === 'ship' ? { ...d, mode: 'download' } : d
  }
  return { mode: productKind === 'physical' ? 'ship' : 'download' }
}

/** What the seller still has to fill in before this delivery works, or null when it is complete. PURE. */
export function deliveryGap(d: ProductDelivery): string | null {
  if (d.mode === 'download' && !d.url) return 'Add the download link buyers get after paying.'
  if (d.mode === 'link' && !d.url) return 'Add the link buyers are sent to after paying.'
  return null
}
