// THE NEW WORLD SITE'S LIVE ROWS (LIVE-2053). The New World block family (components/page-editor/blocks/new-world.tsx) already
// reads the Space's events, reviews, FAQ, team, circles, booking and business info off `metadata.space`, the same bag
// SpaceEvents / SpaceBooking / SpaceReviews read. Three functions have rows no bag field carries: memberships (the plans
// block), the Space's shop (the shop block) and its library of journeys and practices (the posts block). This module
// reads those three through the readers the Space page already trusts and says, per function, whether the Space has the
// function ON at all, so a block for a function the kit turns off renders nothing and a block for a function with no
// rows yet shows its honest empty state instead.
//
// Split in two so the mapping is testable without a database: `newWorldLiveFrom` is PURE and `loadNewWorldLive`
// (server-only, lib/sites/new-world-live-load.ts) feeds it the rows. The site render (components/sites/site-page.tsx)
// attaches the result under `metadata.space.newWorld` only when the page carries a New World block.

import type { MembershipTier } from '@/lib/spaces/memberships'
import type { CommerceProduct, CommerceVariant } from '@/lib/commerce/types'
import { siteProductPhoto, siteProductFacts, siteProductPath, type SiteProductKind } from './site-shop'
import type { SpacePracticesData } from '@/lib/spaces/content-data'
import { formatPriceCents } from '@/lib/commerce/types'

/** One row a New World card draws: the words only, no markup. `href` is app-relative; the block prefixes the site's origin. */
export interface NewWorldLiveRow {
  id: string
  name: string
  body: string
  price: string
  meta: string
  href: string | null
  image: string | null
  featured: boolean
  /** A plan's included perks, one line each (LIVE-3880). Absent on shop and library rows. */
  features?: string[]
  /** A plan's price split for a PlanCard: the amount ("$90") and its period ("/ month"). Absent elsewhere. */
  amount?: string
  per?: string
  /** A plan's join page on the Space website itself, `/join/<tier id>` (LIVE-3880), or null for a free tier,
   *  which is joined in the app. Site-relative: the role block keeps it on the site. */
  joinPath?: string | null
}

/** One product as the website's role blocks draw it (LIVE-3882): the design system's ProductCard in the Shop role and its
 *  BookingCard in the Booking role. Words only. `path` is the product's page on the Space website itself, site-relative. */
interface SiteShopRow {
  id: string
  kind: SiteProductKind
  category?: string
  alt?: string
  focus?: string
  edition?: string
  name: string
  /** Who sells it: the Space's own name. */
  maker: string
  body: string
  price: string
  /** "Package", "Gift card" or ''. */
  tag: string
  /** A saving the owner wrote ("Saves $100"), or ''. */
  badge: string
  includes: string[]
  duration: string
  /** Initials for the monogram a card draws when there is no photo. */
  mark: string
  image: string | null
  path: string
}

/** A function's live state: `on` is the Space's own switch (a kit with the function off renders nothing), `rows` its rows. */
interface NewWorldLiveList {
  on: boolean
  rows: NewWorldLiveRow[]
}

export interface NewWorldLive {
  plans: NewWorldLiveList
  shop: NewWorldLiveList
  posts: NewWorldLiveList
  /** The Space's ACTIVE products for the website's Shop and Booking role blocks (LIVE-3882). Not gated by the Shop
   *  function switch or the Market listing switch: a product's own status is the one switch the website respects. */
  products?: SiteShopRow[]
  /** The community wall (LIVE-2108): present only when the page draws the wall block. */
  wall?: NewWorldWallList
}

/** One wall post as the site block draws it: words only, no markup, no avatar image (the site is anonymous). */
export interface NewWorldWallPost {
  id: string
  name: string
  /** "From the team" on an announcement, "Member" otherwise. */
  role: string
  /** "Nov 2". */
  date: string
  body: string
  /** "14 high fives · 3 replies", or '' when the post has neither. */
  meta: string
  announcement: boolean
}

/** The wall as the block reads it: `on` is whether anyone may read this wall (the anon read returned rows), `href` the
 *  wall page in the app. A wall nobody outside may read comes back off, and the block draws nothing. */
interface NewWorldWallList {
  on: boolean
  href: string | null
  rows: NewWorldWallPost[]
}

/** The row shape `space_wall_feed` returns, as much of it as the block reads. */
export interface NewWorldWallSource {
  id: string
  body: string | null
  post_type: string
  created_at: string
  reaction_count: number | null
  comment_count: number | null
  author: { display_name?: string | null } | null
}

export interface NewWorldLiveInput {
  /** The Space's slug, for the plans link into the app. */
  slug: string | null
  /** Which switches are ON (lib/spaces/functions.ts): memberships, shop, journeys and practices. */
  switches: { memberships: boolean; shop: boolean; journeys: boolean; practices: boolean }
  tiers: readonly MembershipTier[]
  products: readonly CommerceProduct[]
  practices: SpacePracticesData | null
  /** Each product's options, by product id, for a "From $50" price (LIVE-3882). Absent reads as none. */
  variants?: ReadonlyMap<string, readonly CommerceVariant[]>
  /** The Space's name, printed as the maker on a product card. */
  maker?: string
}

/** The product kinds a Space website sells on its own page (LIVE-3882): the two a visitor can pay for with an email
 *  alone (lib/commerce/checkout.ts GUEST_BUYABLE_KINDS, less a Journey, which is sold from its own page). */
const SITE_SHOP_KINDS: ReadonlySet<string> = new Set(['physical', 'digital'])

/** PURE: the website's product rows from the Space's catalog. Active products only, in the catalog's own order. */
export function siteShopRowsFrom(products: readonly CommerceProduct[], variants: ReadonlyMap<string, readonly CommerceVariant[]> = new Map(), maker = ''): SiteShopRow[] {
  return products
    .filter((p) => p.status === 'active' && SITE_SHOP_KINDS.has(p.productKind) && p.title.trim())
    .map((p) => {
      const f = siteProductFacts(p, variants.get(p.id) ?? [])
      return { id: p.id, kind: f.kind, category: p.category?.trim() || f.tag, ...siteProductPhoto(p), name: p.title.trim(), maker: maker.trim(), body: p.metadata?.siteCard && f.kind === 'product' ? f.body.split(/\n\s*\n/, 1)[0] : f.body, price: f.price, tag: f.tag, badge: f.badge, includes: f.includes, duration: f.duration, mark: f.mark, image: p.images[0] ?? null, path: siteProductPath(p.id) }
    })
}

/** Does this doc carry a role Shop or Booking block (LIVE-3882)? Both can draw the Space's products, so the site
 *  render reads the catalog only for a page that has one. */
export function docHasLiveShopRoles(doc: unknown): boolean {
  return /"type":"Role(?:Shop|Booking)"|"cardHref":"~?\/shop\/[a-f0-9-]{36}"/.test(JSON.stringify(doc ?? null))
}

/** "$20 / mo", "$200 / yr" or "Free" (a tier never shows a blank price; the design prints every plan's). */
export function planPriceLabel(tier: Pick<MembershipTier, 'priceCents' | 'interval'>): string {
  if (!tier.priceCents || tier.priceCents <= 0) return 'Free'
  const amount = formatPriceCents(tier.priceCents)
  return tier.interval === 'year' ? `${amount} / yr` : tier.interval === 'month' ? `${amount} / mo` : amount
}

/** Does this doc (a page doc or a block list) carry a New World block? Cheap string test, like docHasNetworkBlocks. */
export function docHasNewWorldBlocks(doc: unknown): boolean {
  return /"type":"NewWorld[A-Z]/.test(JSON.stringify(doc ?? null))
}

/** Does this doc carry the community wall block? The wall read runs only then (LIVE-2108). */
/** Does this doc carry a role Membership block (LIVE-3880)? Its plans read the same live rows. */
export function docHasLivePlanRoles(doc: unknown): boolean {
  return /"type":"RoleMembership"/.test(JSON.stringify(doc ?? null))
}

export function docHasNewWorldWall(doc: unknown): boolean {
  return /"type":"NewWorldSpaceWall"/.test(JSON.stringify(doc ?? null))
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
const shortDate = (iso: string): string => {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

/** PURE: the wall posts the block draws from the rows `space_wall_feed` returned to an anonymous reader. `rows` null means
 *  the read failed or returned nothing anyone may see, so the wall is off and the block draws nothing. Posts with no words
 *  (a photo alone) are skipped; the newest three with words draw. */
export function wallPostsFrom(rows: readonly NewWorldWallSource[] | null, slug: string | null, limit = 3): NewWorldWallList {
  const href = slug ? `/spaces/${slug}/community` : null
  if (!rows) return { on: false, href, rows: [] }
  const posts: NewWorldWallPost[] = rows
    .filter((r) => (r.body ?? '').trim())
    .slice(0, limit)
    .map((r) => {
      const announcement = r.post_type === 'announcement'
      const reactions = r.reaction_count ?? 0
      const replies = r.comment_count ?? 0
      return {
        id: r.id,
        name: (r.author?.display_name ?? '').trim() || 'A member',
        role: announcement ? 'From the team' : 'Member',
        date: shortDate(r.created_at),
        body: (r.body ?? '').trim(),
        meta: [reactions > 0 ? plural(reactions, 'high five', 'high fives') : '', replies > 0 ? plural(replies, 'reply', 'replies') : ''].filter(Boolean).join(' · '),
        announcement,
      }
    })
  return { on: posts.length > 0, href, rows: posts }
}

/** PURE: the three lists from the Space's rows and switches. The first active tier the owner sorted to the top is the
 *  featured plan when the Space has more than one (the design's "Most chosen" badge on one card). */
export function newWorldLiveFrom(input: NewWorldLiveInput): NewWorldLive {
  const plansHref = input.slug ? `/spaces/${input.slug}/memberships` : null
  const tiers = input.tiers.filter((t) => t.isActive !== false && t.name.trim())
  const plans: NewWorldLiveRow[] = tiers.map((t, i) => ({
    id: t.id ?? `tier-${i}`,
    name: t.name.trim(),
    body: (t.description ?? '').trim() || t.benefits.filter(Boolean).slice(0, 3).join(' · '),
    price: planPriceLabel(t),
    meta: t.capacity !== null && t.capacity > 0 ? `${t.capacity} places` : '',
    href: plansHref,
    image: null,
    featured: tiers.length > 1 && i === 0,
    features: t.benefits.map((b) => b.trim()).filter(Boolean),
    amount: t.priceCents > 0 ? formatPriceCents(t.priceCents) : 'Free',
    per: t.priceCents > 0 ? (t.interval === 'year' ? '/ year' : t.interval === 'month' ? '/ month' : '') : '',
    joinPath: t.id && t.priceCents > 0 ? `/join/${t.id}` : null,
  }))
  const shop: NewWorldLiveRow[] = input.products
    .filter((p) => p.status === 'active' && p.productKind !== 'journey' && p.title.trim())
    .map((p) => ({
      id: p.id,
      name: p.title.trim(),
      body: (p.description ?? '').trim(),
      price: p.priceCents > 0 ? formatPriceCents(p.priceCents, p.currency) : 'Free',
      meta: p.category ?? '',
      href: `/market/${p.id}`,
      image: p.images[0] ?? null,
      featured: false,
    }))
  const library = input.practices
    ? [
        ...(input.switches.journeys ? input.practices.journeys : []).map((j) => ({ ...j, kind: 'Journey', href: `/journeys/${j.slug}` })),
        ...(input.switches.practices ? input.practices.practices : []).map((p) => ({ ...p, kind: 'Practice', href: `/practices/${p.id}` })),
      ]
    : []
  const posts: NewWorldLiveRow[] = library
    .filter((r) => r.title.trim())
    .map((r) => ({
      id: r.id,
      name: r.title.trim(),
      body: (r.summary ?? '').trim(),
      price: '',
      meta: r.kind === 'Journey' && r.adoptCount > 0 ? `${r.adoptCount} on it` : r.kind,
      href: r.href,
      image: null,
      featured: false,
    }))
  return {
    plans: { on: input.switches.memberships, rows: input.switches.memberships ? plans : [] },
    shop: { on: input.switches.shop, rows: input.switches.shop ? shop : [] },
    posts: { on: input.switches.journeys || input.switches.practices, rows: posts },
    products: siteShopRowsFrom(input.products, input.variants, input.maker),
  }
}

/** The bag as a block reads it off `metadata.space.newWorld`, or null when the render did not attach one (the editor
 *  canvas, a preview, an older render): the block then falls back to the owner's rows. */
export function readNewWorldLive(space: unknown): NewWorldLive | null {
  const bag = (space as { newWorld?: unknown } | undefined)?.newWorld
  if (!bag || typeof bag !== 'object') return null
  const b = bag as Partial<NewWorldLive>
  const list = (l: unknown): NewWorldLiveList | null =>
    l && typeof l === 'object' && typeof (l as NewWorldLiveList).on === 'boolean' && Array.isArray((l as NewWorldLiveList).rows) ? (l as NewWorldLiveList) : null
  const plans = list(b.plans)
  const shop = list(b.shop)
  const posts = list(b.posts)
  if (!plans || !shop || !posts) return null
  const w = b.wall
  const wall = w && typeof w === 'object' && typeof w.on === 'boolean' && Array.isArray(w.rows) ? { on: w.on, href: typeof w.href === 'string' ? w.href : null, rows: w.rows } : undefined
  const products = Array.isArray(b.products) ? { products: b.products } : {}
  return wall ? { plans, shop, posts, ...products, wall } : { plans, shop, posts, ...products }
}
