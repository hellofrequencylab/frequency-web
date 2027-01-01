// THE SPACE WEBSITE'S SHOP (LIVE-3882). A Space website draws the Space's own products as the design system's cards and
// sells each one on the site itself: `/shop/<product id>` is a page of the site, paid on the page with an email, so a
// visitor is never sent to Frequency to buy (owner 2026-12-15: every feature "stays ON the site"). This module is the
// PURE half: what a product reads as on a card (a package, a gift card or a plain product), and the path of its page.
//
// WHAT THE WEBSITE SHOWS. Every ACTIVE product of the Space. The Market listing switch (`marketPublished`) and the
// Space's Shop tab are about Frequency's own surfaces, so neither hides a product here: an owner can keep a product
// off the Market, leave the Shop tab unpublished, and still sell it from the website. A product's own status is the
// one switch the website respects (draft, sold out and archived are not drawn).

import type { CommerceProduct, CommerceVariant } from '@/lib/commerce/types'
import { effectiveVariantPriceCents, formatPriceCents } from '@/lib/commerce/types'
import { readDelivery } from '@/lib/commerce/delivery'

/** A product id as it appears in a site path (a UUID). */
export const SITE_PRODUCT_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** The product's page on the Space website, site-relative: the role blocks keep it on the site (siteLocalHref). */
export function siteProductPath(productId: string): string {
  return `/shop/${productId}`
}

export type SiteProductKind = 'package' | 'gift_card' | 'product'

interface SiteProductFacts {
  kind: SiteProductKind
  /** The small tag on the card: "Package", "Gift card", or '' for a plain product. */
  tag: string
  /** The line under the name. */
  body: string
  /** What a package holds, one line each. Empty for anything that is not a package. */
  includes: string[]
  /** A saving the owner wrote ("Saves $100"), lifted out of the words to sit as the card's badge. */
  badge: string
  /** How long it runs or stays valid, when the owner stored one (`metadata.duration`). */
  duration: string
  /** "$380", or "From $50" when the options differ in price, or "Free". */
  price: string
  /** Two letters for the monogram a card draws when the product has no photo. */
  mark: string
}

const sentences = (text: string) =>
  text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim().replace(/[.]+$/, ''))
    .filter(Boolean)

/** Up to two initials from a name: "Scalp Spa package" is "SS", "Gift card" is "GC". */
export function productMark(title: string): string {
  const words = title.trim().split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w))
  const letters = words.slice(0, 2).map((w) => [...w.replace(/[^\p{L}\p{N}]/gu, '')][0] ?? '')
  return letters.join('').toUpperCase()
}

/** Is this product a package? The owner says so with the word in its name, a `package` tag, or stored contents. */
export function isPackageProduct(p: Pick<CommerceProduct, 'title' | 'tags' | 'metadata'>): boolean {
  if (/\bpackages?\b/i.test(p.title)) return true
  if (p.tags.some((t) => t.trim().toLowerCase() === 'package')) return true
  return Array.isArray(p.metadata?.includes) && p.metadata.includes.length > 0
}

// Only these display fields travel from a product to a website. Never pass seller metadata to a client block.
export function siteProductPhoto(product: CommerceProduct) {
  const data = product.metadata?.siteCard as Record<string, unknown> | undefined
  const text = (value: unknown, max: number) => typeof value === 'string' ? value.trim().slice(0, max) : ''
  const samePhoto = data?.image === product.images[0]
  const crop = samePhoto ? text(data?.focus, 12) : ''
  return {
    alt: (samePhoto && text(data?.alt, 240)) || product.title.trim(),
    focus: /^(?:100|[0-9]{1,2})% (?:100|[0-9]{1,2})%$/.test(crop) ? crop : '',
    edition: text(data?.badge, 20),
  }
}

/** The price a card prints. With options at different prices it is the lowest, as "From $50". */
export function siteProductPrice(p: Pick<CommerceProduct, 'priceCents' | 'currency'>, variants: readonly CommerceVariant[] = []): string {
  const active = variants.filter((v) => v.active)
  if (!active.length) return p.priceCents > 0 ? formatPriceCents(p.priceCents, p.currency) : 'Free'
  const prices = active.map((v) => effectiveVariantPriceCents(p, v))
  const low = Math.min(...prices)
  const label = low > 0 ? formatPriceCents(low, p.currency) : 'Free'
  return prices.some((c) => c !== low) ? `From ${label}` : label
}

/** PURE: what a product reads as on the website's cards and on its own page. */
export function siteProductFacts(p: CommerceProduct, variants: readonly CommerceVariant[] = []): SiteProductFacts {
  const delivery = readDelivery(p.productKind, p.metadata)
  const kind: SiteProductKind = delivery?.mode === 'gift_card' ? 'gift_card' : isPackageProduct(p) ? 'package' : 'product'
  const words = (p.description ?? '').trim()
  const stored = Array.isArray(p.metadata?.includes) ? (p.metadata.includes as unknown[]).filter((l): l is string => typeof l === 'string' && !!l.trim()).map((l) => l.trim()) : []
  let body = words
  let includes: string[] = []
  let badge = ''
  if (kind === 'package') {
    // A package's words are short sentences: the first says what it is, a "Saves $100" line is the badge, and the
    // rest are what it holds. Contents the owner stored on the product win over the sentences.
    const lines = sentences(words)
    const saving = lines.find((l) => /^saves?\b/i.test(l)) ?? ''
    const rest = lines.filter((l) => l !== saving)
    badge = saving
    body = rest[0] ?? ''
    includes = stored.length ? stored : rest.slice(1)
  }
  const duration = typeof p.metadata?.duration === 'string' ? p.metadata.duration.trim() : ''
  return {
    kind,
    tag: kind === 'package' ? 'Package' : kind === 'gift_card' ? 'Gift card' : '',
    body,
    includes,
    badge,
    duration,
    price: siteProductPrice(p, variants),
    mark: productMark(p.title),
  }
}
