import Link from 'next/link'
import { MemberHead } from '@/components/frequency/members/shared/member-head'
import { EmptyState } from '@/components/ui/empty-state'
import { Suspense } from 'react'
import '@/app/themes/active/members-b'
import '@/app/themes/active/members-market'
import { FqIcon } from '@/components/frequency/icon'
import { LISTING_KINDS, type ListingKind } from '@/lib/marketplace-core'
import { marketGroupForKind, type MarketItem } from '@/lib/commerce/types'
import type { ProductRating } from '@/lib/commerce/reviews'
import type { MarketCardFacts } from '@/lib/commerce/market-cards'
import { FqItemGrid, type FqGridItem, type FqGridSection } from './item-grid'
import { FqHiddenAreaNote, EVENTS_DOOR_HREF } from './areas'
import { FqAreaTip } from './area-nav'
import { marketCard } from './market-card'
import { HousingFilters, type HousingFilterValues } from './housing-filters'
import { HubLinks } from '@/components/frequency/members/shared/hub-links'
import { hubLinks, type FqMenuViewer } from '@/components/frequency/members/shell/nav'
import { AREA_PREFIX } from '@/lib/marketplace/visibility'
import { HOUSING_KINDS, PROPERTY_TYPES } from '@/lib/listings/types'
import { SaveListingButton } from '@/components/marketplace/save-listing-button'
import { MarketFacetForm } from '@/components/marketplace/market-facet-form'
import { hasMarketFacets, marketHref, NO_MARKET_FACETS, type MarketFacets } from '@/lib/commerce/market-facets'

// MARKETPLACE INDEX BODIES (design_handoff_marketplace_redesign §3). Every area draws the same
// skeleton: the operator's hidden-area bar, the page head (kicker, title with its serif phrase, a meta
// line with counts, actions on the right), the area tip, the tools row (filter chips; find, Near me,
// Sort), then sections of `.fe` cards with at most one spotlight each.
//
//   · MARKET (/market): Featured makers (a spotlight plus three cards), then Products, Services and
//     Tickets rails. A member listing, or a Space that cannot take payment, is the same card with an
//     outline "Message to buy" pill (requirements 1 and 2).
//   · CLASSIFIEDS (/classifieds): a neighbor board. No Buy anywhere (requirement 3).
//   · HOUSING (/housing): rent and amenity filter panel; arranged with the lister, nothing paid here.
//   · FREQUENCY STORE (/store): a soft spotlight, then cards. Always its own checkout (requirement 4).

type FqClassified = {
  id: string
  title: string
  kind: ListingKind
  priceNote: string | null
  image: string | null
  seller: string | null
  place: string | null
  description: string | null
  lat: number | null
  lng: number | null
  category: string | null
  createdAt: string
  unclaimed: boolean
}

const KIND_CHIP: Record<ListingKind, string> = { offer: 'Offers', free: 'Free', lend: 'Lend', request: 'Requests' }

function classifiedPrice(l: FqClassified): string {
  if (l.kind === 'free') return 'Free'
  if (l.priceNote) return l.priceNote
  return LISTING_KINDS.find((k) => k.key === l.kind)?.label ?? ''
}

function Intro({ body, ctaLabel, ctaHref }: { body: string | null; ctaLabel: string | null; ctaHref: string | null }) {
  if (!body && !(ctaLabel && ctaHref)) return null
  return (
    <div className="mk-tip">
      {body && <p>{body}</p>}
      {ctaLabel && ctaHref && (
        <a className="btn sm" href={ctaHref}>
          {ctaLabel}
        </a>
      )}
    </div>
  )
}

/** The Marketplace hub's children less its areas, which the area bar already draws. */
const AREA_HREFS: readonly string[] = Object.values(AREA_PREFIX)
const marketplaceHubLinks = (v: FqMenuViewer) => hubLinks('/marketplace', v).filter((l) => !AREA_HREFS.includes(l.href))

/** Loads the next step of a board under what is already on screen. */
function ShowMore({ href }: { href: string | null }) {
  if (!href) return null
  return (
    <div className="mk-chips">
      <Link className="btn sm" href={href} scroll={false}>
        Show more
      </Link>
    </div>
  )
}

/** Lister-typed categories, folded so "furniture" and "Furniture " are one filter. */
function tidyCategory(raw: string | null): string | null {
  const c = raw?.trim().replace(/\s+/g, ' ').toLowerCase()
  return c ? c[0].toUpperCase() + c.slice(1) : null
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export function FqClassifiedsBody({
  listings,
  activeKind,
  signedIn,
  stats,
  intro,
  savedIds,
  savedOnly,
  moreHref,
}: {
  listings: FqClassified[]
  activeKind: ListingKind | null
  signedIn: boolean
  /** Kept for the caller; the redesign's meta line states the board's rule instead. */
  subtitle?: string
  /** The whole board's counts (one unfiltered read), for the meta line. */
  stats: { total: number; free: number; lend: number; request: number }
  intro: { body: string | null; ctaLabel: string | null; ctaHref: string | null }
  savedIds: string[]
  savedOnly: boolean
  moreHref: string | null
}) {
  const saved = new Set(savedIds)
  const meta = [
    'Meet up to swap. No in-app payment.',
    plural(stats.total, 'listing'),
    stats.free > 0 ? `${stats.free} free` : null,
    stats.lend > 0 ? `${stats.lend} to lend` : null,
    stats.request > 0 ? plural(stats.request, 'request') : null,
  ]
    .filter(Boolean)
    .join(' · ')
  const items: FqGridItem[] = listings.map((l) => ({
    id: l.id,
    href: `/classifieds/${l.id}`,
    title: l.title,
    price: classifiedPrice(l),
    sub: null,
    image: l.image,
    text: `${l.title} ${l.description ?? ''} ${l.seller ?? ''} ${l.category ?? ''}`,
    category: tidyCategory(l.category),
    at: l.createdAt,
    corner: <SaveListingButton board="classifieds" listingId={l.id} initialSaved={saved.has(l.id)} signedIn={signedIn} signInNext="/classifieds" market />,
    cta: l.unclaimed ? 'Claim' : 'Message',
    tone: 'out',
    tag: l.unclaimed ? 'Unclaimed' : KIND_CHIP[l.kind],
    kicker: l.place,
    seller: l.seller ? { name: l.seller } : null,
    lat: l.lat,
    lng: l.lng,
  }))

  const chips = (
    <nav className="mk-chips" aria-label="Kind">
      <Link href="/classifieds" className={activeKind || savedOnly ? 'chip' : 'chip on'} aria-current={activeKind || savedOnly ? undefined : 'page'}>
        All
      </Link>
      {LISTING_KINDS.map((k) => (
        <Link
          key={k.key}
          href={`/classifieds?kind=${k.key}`}
          className={activeKind === k.key ? 'chip on' : 'chip'}
          aria-current={activeKind === k.key ? 'page' : undefined}
        >
          {KIND_CHIP[k.key]}
        </Link>
      ))}
      {signedIn && (
        <Link href={savedOnly ? '/classifieds' : '/classifieds?saved=1'} className={savedOnly ? 'chip on' : 'chip'} aria-current={savedOnly ? 'page' : undefined}>
          Saved
        </Link>
      )}
    </nav>
  )

  return (
    <>
      <FqHiddenAreaNote area="market" />
      <MemberHead
        kicker="Classifieds"
        title={<>Swap it <span className="serif">locally.</span></>}
        meta={meta}
        actions={
          signedIn ? (
            <Link className="btn pa sm" href="/classifieds/new">
              <FqIcon name="plus" />
              Post a listing
            </Link>
          ) : undefined
        }
      />
      <FqAreaTip area="market" />
      <Intro {...intro} />

      {listings.length === 0 ? (
        <>
          <div className="mk-tools">{chips}</div>
          <EmptyState
            title={savedOnly ? 'Nothing saved yet' : activeKind ? 'Nothing here yet' : 'Classifieds is just getting started'}
            description={
              savedOnly
                ? 'Tap the plus on a listing to keep it here.'
                : signedIn
                ? 'Post the first listing. Offer something, give it away, or ask for what you need.'
                : 'Sign in to post and respond to listings.'
            }
          />
        </>
      ) : (
        <FqItemGrid
          sections={[{ items, wide: true }]}
          placeholder="Search listings"
          before={chips}
          nearMe={listings.some((l) => l.lat != null)}
        />
      )}
      <ShowMore href={moreHref} />
      <Suspense fallback={null}>
        <HubLinks title="Marketplace" links={marketplaceHubLinks} />
      </Suspense>
    </>
  )
}

const GROUP_LABEL = { products: 'Products', services: 'Services', tickets: 'Tickets' } as const
type Group = keyof typeof GROUP_LABEL

const groupOf = (p: MarketItem): Group => marketGroupForKind(p.productKind)

export function FqMarketBody({
  items,
  group,
  counts,
  signedIn,
  ratings,
  verified,
  founding,
  facts,
  facets,
}: {
  items: MarketItem[]
  group: Group | null
  counts: { total: number; products: number; services: number; tickets: number }
  signedIn: boolean
  ratings: Map<string, ProductRating>
  verified: Map<string, boolean>
  founding: Map<string, boolean>
  /** Sellers and checkout verdicts (lib/commerce/market-cards.ts). */
  facts: MarketCardFacts
  /** The URL facets (DEF-ETSY P4). Absent while the cart switch is off: no filter form renders. */
  facets?: MarketFacets
}) {
  const f = facets ?? NO_MARKET_FACETS
  const filtered = hasMarketFacets(f)
  const ctx = { ratings, verified, founding, ...facts }
  const toItem = (p: MarketItem): FqGridItem => marketCard(p, ctx)
  // FEATURED: makers the community can trust at a glance (Founding, Verified, or rated 4.5+), up to
  // four, shown first on the unfiltered landing only. They leave their rail so no card appears twice.
  const isFeatured = (p: MarketItem) => {
    const r = ratings.get(p.id)
    return !p.projected && (founding.get(p.id) || verified.get(p.id) || (r && r.count > 0 && r.average >= 4.5))
  }
  const featured = group || filtered ? [] : items.filter(isFeatured).slice(0, 4)
  const featuredIds = new Set(featured.map((p) => p.id))
  const sections: FqGridSection[] = group
    ? [{ items: items.filter((p) => groupOf(p) === group).map(toItem), posters: group === 'tickets' }]
    : [
        ...(featured.length > 0
          ? [{ title: 'Featured makers', note: 'Founding, Verified or rated 4.5 and up', items: featured.map(toItem), spotlight: true, spotLead: 'Featured' }]
          : []),
        ...(Object.keys(GROUP_LABEL) as Group[])
          .map((g) => ({
            title: GROUP_LABEL[g],
            seeAll: g === 'tickets' ? EVENTS_DOOR_HREF : marketHref(g, f),
            items: items.filter((p) => groupOf(p) === g && !featuredIds.has(p.id)).map(toItem),
            posters: g === 'tickets',
          }))
          .filter((s) => s.items.length > 0),
      ]
  const empty = sections.every((s) => s.items.length === 0)

  const chips = (
    <nav className="mk-chips" aria-label="Group">
      <Link href={marketHref(null, f)} className={group ? 'chip' : 'chip on'} aria-current={group ? undefined : 'page'}>
        All
      </Link>
      {(Object.keys(GROUP_LABEL) as Group[]).map((g) => (
        <Link key={g} href={marketHref(g, f)} className={group === g ? 'chip on' : 'chip'} aria-current={group === g ? 'page' : undefined}>
          {GROUP_LABEL[g]}
          {counts[g] > 0 && <small>{counts[g]}</small>}
        </Link>
      ))}
    </nav>
  )

  return (
    <>
      <FqHiddenAreaNote area="makers" />
      <MemberHead
        kicker="Market"
        title={<>Buy from your <span className="serif">community.</span></>}
        meta={<>Buy direct, the seller gets paid, the fee stays low · {plural(counts.total, 'listing')}</>}
        actions={
          signedIn ? (
            <div className="row wrap">
              <Link className="btn pa sm" href="/market/sell">
                <FqIcon name="plus" />
                List a product
              </Link>
              <Link className="btn sm" href="/market/manage">
                My storefront
              </Link>
            </div>
          ) : (
            <Link className="btn sm" href="/sign-in?next=/market">
              Sign in to sell
            </Link>
          )
        }
      />
      <FqAreaTip area="makers" />

      {facets && <MarketFacetForm group={group} facets={facets} />}

      {empty ? (
        <>
          <div className="mk-tools">{chips}</div>
          {filtered ? (
            <EmptyState
              variant="no-results"
              title="Nothing matches those filters."
              description="Try a wider price range or clear the filters to start again."
              action={<Link className="btn sm" href={marketHref(group)}>Clear filters</Link>}
            />
          ) : (
            <EmptyState
              title={group ? `No ${GROUP_LABEL[group].toLowerCase()} yet.` : 'Nothing in the Market yet.'}
              description="When people and businesses publish to the Market, they show up here."
            />
          )}
        </>
      ) : (
        <FqItemGrid sections={sections} placeholder="Search the Market" before={chips} />
      )}

      <Suspense fallback={null}>
        <HubLinks title="Marketplace" links={marketplaceHubLinks} />
      </Suspense>
    </>
  )
}

export function FqStoreBody({ products, facts }: { products: MarketItem[]; facts: MarketCardFacts }) {
  const ctx = {
    ratings: new Map<string, ProductRating>(),
    verified: new Map<string, boolean>(),
    founding: new Map<string, boolean>(),
    ...facts,
    kickerLead: 'Frequency Store',
    hrefBase: '/store',
  }
  const items: FqGridItem[] = products.map((p) => ({ ...marketCard(p, ctx), seller: null }))
  return (
    <>
      <FqHiddenAreaNote area="shop" />
      <MemberHead
        kicker="Frequency Store"
        title={<>Wear it, gift it, <span className="serif">show up.</span></>}
        meta="Made and sold by Frequency. Store items check out on their own."
      />
      <FqAreaTip area="shop" />
      {items.length === 0 ? (
        <EmptyState title="The Store is being stocked." description="Clothing, gift cards and event passes are on the way." />
      ) : (
        <FqItemGrid sections={[{ items, spotlight: true, soft: true }]} placeholder="Search the Store" />
      )}
    </>
  )
}

type FqHome = {
  id: string
  title: string
  description: string | null
  image: string | null
  priceNote: string | null
  category: string | null
  city: string | null
  lat: number | null
  lng: number | null
  createdAt: string
  unclaimed: boolean
}

const RENT = /^\$[\d,]+$/

export function FqHousingBody({
  homes,
  savedIds,
  selectedType,
  savedOnly,
  filters,
  moreHref,
  hasFacets,
}: {
  homes: FqHome[]
  savedIds: string[]
  selectedType: string
  savedOnly: boolean
  filters: HousingFilterValues
  moreHref: string | null
  hasFacets: boolean
}) {
  const saved = new Set(savedIds)
  const typeLabel = (slug: string | null) => PROPERTY_TYPES.find((t) => t.slug === slug)?.label ?? slug
  const items: FqGridItem[] = homes.map((h) => {
    const price = h.priceNote?.trim() || 'On request'
    return {
      id: h.id,
      href: `/housing/${h.id}`,
      title: h.title,
      price,
      priceNote: RENT.test(price) ? 'a month' : null,
      sub: null,
      image: h.image,
      text: `${h.title} ${h.description ?? ''} ${h.city ?? ''}`,
      cta: 'View',
      tone: 'out',
      tag: h.unclaimed ? 'Unclaimed' : typeLabel(h.category),
      kicker: h.city,
      at: h.createdAt,
      lat: h.lat,
      lng: h.lng,
      corner: <SaveListingButton listingId={h.id} initialSaved={saved.has(h.id)} signedIn market />,
    }
  })
  // Switch only the property type. A new search starts on page one.
  const typeHref = (slug?: string) => {
    const query = new URLSearchParams()
    if (slug) query.set('type', slug)
    for (const key of ['kind', 'min', 'max', 'beds', 'by'] as const) {
      if (filters[key]) query.set(key, filters[key])
    }
    if (filters.pets) query.set('pets', '1')
    if (filters.furnished) query.set('furnished', '1')
    for (const amenity of filters.amenities) query.append('amenity', amenity)
    return query.size ? `/housing?${query}` : '/housing'
  }
  const chips = (
    <nav className="mk-chips" aria-label="Property type">
      <Link href={typeHref()} className={!selectedType && !savedOnly ? 'chip on' : 'chip'} aria-current={!selectedType && !savedOnly ? 'page' : undefined}>
        All
      </Link>
      {PROPERTY_TYPES.map((t) => (
        <Link key={t.slug} href={typeHref(t.slug)} className={selectedType === t.slug ? 'chip on' : 'chip'} aria-current={selectedType === t.slug ? 'page' : undefined}>
          {t.label}
        </Link>
      ))}
      <Link href={savedOnly ? '/housing' : '/housing?saved=1'} className={savedOnly ? 'chip on' : 'chip'} aria-current={savedOnly ? 'true' : undefined}>
        Saved
      </Link>
    </nav>
  )
  return (
    <>
      <FqHiddenAreaNote area="housing" />
      <MemberHead
        kicker="Housing"
        title={<>Find a place <span className="serif">near your people.</span></>}
        meta={<>Arranged directly with the lister. Nothing is paid through Frequency. · {moreHref ? `${homes.length} places so far` : plural(homes.length, 'place')}</>}
        actions={
          <div className="row wrap">
            <Link className="btn pa sm" href="/housing/new">
              <FqIcon name="plus" />
              List housing
            </Link>
            <Link className="btn sm" href="/housing/roommates">
              Find a roommate
            </Link>
          </div>
        }
      />
      <FqAreaTip area="housing" />

      {!savedOnly && <HousingFilters key={typeHref(selectedType)} values={filters} kinds={HOUSING_KINDS.map(({ key, label }) => ({ key, label }))} active={hasFacets} />}

      {items.length === 0 ? (
        <>
          <div className="mk-tools">{chips}</div>
          {hasFacets ? (
            <div className="mk-empty">
              <p>No places match. Try a higher rent, a later date or fewer must-haves.</p>
              <Link className="chip" href="/housing">
                Clear filters
              </Link>
            </div>
          ) : (
            <EmptyState
              title={savedOnly ? 'Nothing saved yet' : 'No housing listed near you yet'}
              description={
                savedOnly
                  ? 'Tap the plus on a home to keep it here.'
                  : 'List a room, a rental or a sublet. Roommate listings match to members you would get along with.'
              }
            />
          )}
        </>
      ) : (
        <FqItemGrid sections={[{ items }]} placeholder="Search housing" before={chips} nearMe={homes.some((h) => h.lat != null)} categories={false} />
      )}
      <ShowMore href={moreHref} />
    </>
  )
}
