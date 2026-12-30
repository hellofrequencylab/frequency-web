import { PayPalBuyButton } from '@/components/marketplace/paypal-buy-button'
import { paypalMerchantFor } from '@/lib/commerce/providers/accounts'
import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { getProduct, getSellerContact, listPublicSpaceCatalog } from '@/lib/commerce/products'
import { sellerFaces } from '@/lib/commerce/orders'
import { resolvedNetworkRate, spaceNetworkBps } from '@/lib/billing/fees'
import {
  FqInfoCards,
  FqListingSection,
  FqMoneyNote,
  FqMoreRows,
  FqPanelNote,
  FqTrustLines,
} from '@/components/frequency/members/marketplace/listing-layout'
import { FqBuyBar } from '@/components/frequency/members/marketplace/listing-gallery'
import { canTakePayments } from '@/lib/commerce/selling'
import { spacePaymentsVerdict } from '@/lib/pricing/payments-gate'
import { getSpaceById, getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { readStorefrontConfig } from '@/lib/spaces/storefront'
import { listPublicOpenSlots, getPublicSpaceBookingTimezone } from '@/lib/spaces/booking'
import { getProductReviews } from '@/lib/commerce/reviews'
import { ViewerOwnerSwap } from '@/components/marketplace/viewer-owner-swap'
import { ViewerProvider } from '@/components/layout/viewer-chrome'
import { sellerVerifiedForProduct } from '@/lib/commerce/seller-verification'
import { ReportButton } from '@/components/marketplace/report-button'
import { ProductReviews } from '@/components/marketplace/product-reviews'
import { Suspense } from 'react'
import { AttachedRecordingsSection } from '@/components/airwaves/attached-recordings-section'
import { ServiceBookingPicker } from '@/components/marketplace/service-booking-picker'
import { VariantPicker } from '@/components/marketplace/variant-picker'
import { ListingDetailTemplate } from '@/components/templates/listing-detail-template'
import { listingDetailFromProduct, type ListingAction } from '@/lib/listings-shared/detail-view'
import { listingMetadata } from '@/lib/listings-shared/listing-seo'
import { getListingComments } from '@/lib/marketplace/listing-comments'
import { getHighestOfferCents } from '@/lib/marketplace/listing-offers'
import { BuyButton } from '@/app/(main)/marketplace/buy-button'
import { AddToCartButton } from '@/app/(main)/marketplace/add-to-cart-button'
import { cartEnabled } from '@/lib/commerce/cart-flag'
import { JourneySalesBody } from '@/components/marketplace/journey-sales-body'
import { AtAGlanceCard, journeyFacts } from '@/components/journey/discovery-widgets'
import { getPlanById } from '@/lib/journey-plans'
import { journeyMemberPath } from '@/lib/journeys/sales-path'
import { listActiveVariants } from '@/lib/commerce/variants'
import { effectiveVariantPriceCents, effectiveVariantStock, isBookableServiceKind, describePrice } from '@/lib/commerce/types'
import type { ServiceConfig, Price } from '@/lib/commerce/types'
import { PriceInput } from '@/components/commerce/price-input'
import { DELIVERY_PROMISE, readDelivery } from '@/lib/commerce/delivery'
import { ListingContactDialog } from '@/components/marketplace/listing-contact-dialog'
import { listingFacts } from '@/lib/commerce/listing-facts'

// ListingDetailTemplate draws the kit's listing page; this page's own purchase panel and its plain-text
// states follow it into the kit (`.panel`, `.btn pa`, `.t2`). The islands inside (Buy, variants, booking,
// reviews) are the same components on the same checkout path.

// Public Market listing, advertised in app/sitemap.ts. force-dynamic here would keep the
// crawler on a full render after the (main) public chrome stops reading auth. Own review
// and buy-button state hydrate from /api/viewer / BuyButton. ISR window matches /discover.
export const revalidate = 3600

// ISR on a dynamic segment needs this (Next 16, generate-static-params.md: "you must return an
// empty array from generateStaticParams ... in order to revalidate (ISR) paths at runtime").
// Without it the route rendered per request with a private, no-store cache-control even though
// `revalidate` was set; /events/<slug> cached only because it already had one (LIVE-884). An empty
// list prerenders nothing at build: each path is generated on its first visit and cached.
export async function generateStaticParams(): Promise<{ id: string }[]> {
  return []
}

function usd(cents: number, currency = 'usd') {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: currency.toUpperCase() }).format(cents / 100)
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params
  const product = await getProduct(id)
  if (!product) return { title: 'Product not found', robots: { index: false, follow: false } }
  // A lightweight price label is enough for the head (the full service/variant nuance lives in the
  // page body). Free/contact services read plainly; everything else is the base price.
  const priceLabel =
    product.priceCents > 0 ? usd(product.priceCents, product.currency ?? 'usd') : 'Free'
  const meta = listingMetadata(listingDetailFromProduct(product, { isOwner: false, priceLabel }))

  // ── ONE CANONICAL URL, AND THE CHAIN COLLAPSED (ADR-1400, amending ADR-1398 §4) ───────────────
  // ADR-1398 pointed this page at `/journeys/<slug>`, which was right that the Journey slug beats a
  // product uuid (readable, and permanent across a re-price, which archives the product row and
  // writes a new one) and wrong about which Journey URL. `/journeys/<slug>` declares ITS canonical
  // to be `/discover/journeys/<slug>`, so this was a CHAIN: market -> member page -> public page,
  // each hop pointing at a URL that disclaimed itself. Worse, the member page redirects a
  // signed-out visitor away (TWIN_RULES), so the URL search was being consolidated onto was one
  // most of the audience could not load.
  //
  // It now points at the end of that chain directly. `/discover/journeys/<slug>` is readable,
  // permanent, publicly reachable, already self-canonical, and since ADR-1400 it states the price
  // and carries the Offer in its structured data -- which is what makes it a legitimate target for
  // a product page rather than a marketing stub.
  if (product.journeyPlanId) {
    const plan = await getPlanById(product.journeyPlanId)
    if (plan) {
      meta.alternates = { ...(meta.alternates ?? {}), canonical: `/discover/journeys/${plan.plan.slug}` }
    }
  }
  return meta
}

/** Map a service's quote onto the unified buyer Price (Pricing Options P2). `choose` reads the anchor
 *  from the stored suggested amount (falling back to the base price) plus the optional floor. */
function serviceToPrice(priceCents: number, svc: ServiceConfig): Price {
  switch (svc.priceModel) {
    case 'free':
      return { mode: 'free' }
    case 'contact':
      return { mode: 'contact' }
    case 'choose': {
      const price: Price = { mode: 'choose', suggestedCents: svc.suggestedCents ?? priceCents }
      if (svc.minCents != null) price.minCents = svc.minCents
      return price
    }
    default:
      return { mode: 'fixed', amountCents: priceCents }
  }
}

/** The price label for a service, honoring its priceModel (fixed / from / free / contact / choose). */
function servicePriceLabel(priceCents: number, currency: string, svc: ServiceConfig): string {
  if (svc.priceModel === 'free') return 'Free'
  if (svc.priceModel === 'contact') return 'Contact for pricing'
  if (svc.priceModel === 'choose') return describePrice(serviceToPrice(priceCents, svc))
  const base = usd(priceCents, currency)
  return svc.priceModel === 'from' ? `From ${base}` : base
}

export default async function MarketProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const product = await getProduct(id)
  if (!product || product.status !== 'active') notFound()
  // 'booking' is an alias of 'service' for rendering/booking: both take the calendar picker, never a
  // Buy button, so a product_kind='booking' row can never mis-render as a plain product (F11).
  const isService = isBookableServiceKind(product.productKind)

  // A Space-owned listing carries TWO extra publish gates beyond status='active' (which only means
  // "live in the Space's own Shop console"): market_published (opt-in to the global Market) and the
  // storefront.published flag (the public Shop tab). The public page is the anonymous gate only.
  // Managers preview drafts from the Shop console, not here. Maker listings keep active===public.
  const space = product.ownerKind === 'space' && product.ownerSpaceId ? await getSpaceById(product.ownerSpaceId) : null
  // LIVE-4992: PayPal and Venmo beside Buy, only when this Space connected its own PayPal and PayPal is on.
  const paypalOn =
    !!space && (product.productKind === 'physical' || product.productKind === 'digital') && !!(await paypalMerchantFor(space.id))
  const storefrontPublished = space ? readStorefrontConfig(space.preferences).published : false
  if (product.ownerKind === 'space') {
    if (!space) notFound()
    const visible = await getVisibleSpaceBySlug(space.slug, null)
    if (!visible || !(product.marketPublished || storefrontPublished)) notFound()
  }

  // ── ONE SALES PAGE (ADR-1404) ────────────────────────────────────────────────────────────────
  // A Journey is not a Market listing with extra copy. Shop and Market are doors. The pitch and
  // the till live on the Journey slug. Leftover `/market/<uuid>` links (emails, old cards, a
  // re-priced row) hop here once, then leave. A missing plan falls through to the generic listing
  // so a deleted Journey does not 404 a paid receipt.
  // Read once: the same row also feeds the purchase panel below (a priced Journey buys ACCESS TO A
  // COURSE, so its panel says so) when the plan has no slug to redirect to.
  const journeyPlan = product.journeyPlanId ? await getPlanById(product.journeyPlanId) : null
  if (journeyPlan?.plan.slug) redirect(journeyMemberPath(journeyPlan.plan.slug))

  const svc = ((product.metadata as Record<string, unknown>)?.service ?? {}) as ServiceConfig

  // Purchasable variants (Etsy-Grade Phase 2): only a plain product carries them (a service books, never
  // buys). With variants the buyer picks one (the picker sets the price + availability); the price label
  // reads "From <min variant price>" and sold-out means EVERY tracked variant is out (not product.stock).
  // Every read below depends only on the product, so they run together rather than one after another.
  const [variants, paymentsVerdict, [slots, tz], [sellerVerified, reviews, comments, highestOfferCents]] = await Promise.all([
    !isService ? listActiveVariants(product.id) : Promise.resolve([]),
    product.ownerKind === 'space' && canTakePayments(product.ownerKind)
      ? spacePaymentsVerdict(product.ownerSpaceId ?? '', { also: 'space_storefront' })
      : Promise.resolve(null),
    // A service pulls its open slots from the Space's availability calendar (booking_space_id).
    // The PUBLIC readers (LIVE-884): the member readers resolve the viewer from the session cookie,
    // which turned every service listing into a per-request render and showed an anonymous visitor
    // no slots at all. The Space was confirmed publicly visible above, the slots are instants only,
    // and bookServiceAction re-checks the chosen slot against live bookings when the member books.
    isService && product.bookingSpaceId
      ? Promise.all([listPublicOpenSlots(product.bookingSpaceId), getPublicSpaceBookingTimezone(product.bookingSpaceId)])
      : Promise.resolve<[Awaited<ReturnType<typeof listPublicOpenSlots>>, string]>([[], 'UTC']),
    // Trust & Safety (Phase 8): the seller verification badge, the reviews block, and the viewer's own
    // review (to prefill). A signed-in non-owner may review; a platform operator may moderate.
    Promise.all([
      sellerVerifiedForProduct(product),
      getProductReviews(product.id),
      getListingComments('product', product.id),
      getHighestOfferCents('product', product.id),
    ]),
  ])
  const hasVariants = variants.length > 0
  const minVariantPrice = hasVariants
    ? Math.min(...variants.map((v) => effectiveVariantPriceCents({ priceCents: product.priceCents }, v)))
    : product.priceCents
  const allVariantsSoldOut =
    hasVariants &&
    variants.every((v) => {
      const s = effectiveVariantStock(v)
      return s != null && s <= 0
    })
  // Public path is active-only (non-active notFound above). Sold-out is stock/variants,
  // not the sold_out status that only the owner preview used to see.
  const soldOut = hasVariants ? allVariantsSoldOut : product.stock === 0

  // R2 (Phase 0): only a Business Space Shop or the Frequency Store may take in-app payments. An
  // individual maker listing is CONNECT-ONLY — the buyer messages the seller instead of a Buy button.
  // ADR-1709 (LIVE-753): personal selling is off, and a Space Shop also has to clear the payments gate
  // on its plan, so the page offers Buy only where the checkout would accept it.
  const connectOnly =
    !canTakePayments(product.ownerKind) || (product.ownerKind === 'space' && !paymentsVerdict?.ok)
  const sellerContact = connectOnly ? await getSellerContact(product.ownerProfileId) : null

  const priceLabel = isService
    ? servicePriceLabel(product.priceCents, product.currency, svc)
    : hasVariants
      ? `From ${usd(minVariantPrice, product.currency)}`
      : usd(product.priceCents, product.currency)

  // The hero action: only the connect-only "Contact seller" path is a plain link. The Buy button,
  // variant picker, and booking calendar are interactive, so they render in the footer purchase panel.
  const heroAction: ListingAction | null =
    connectOnly && sellerContact
      ? { kind: 'contact', label: 'Contact seller', href: `/people/${sellerContact.handle}` }
      : { kind: 'none', label: '', href: '' }

  const baseView = listingDetailFromProduct(product, {
    isOwner: false,
    priceLabel,
    seller: null,
    action: heroAction,
    highestOfferCents,
    // The visible-review aggregate feeds the Product AggregateRating JSON-LD (a commerce AIO signal). Only
    // emitted downstream when count > 0, so a listing with no reviews carries no rating node.
    aggregateRating:
      reviews.average != null && reviews.count > 0
        ? { ratingValue: reviews.average, reviewCount: reviews.count }
        : null,
    // The latest visible reviews feed the individual schema.org Review nodes (quotable text + star
    // rich results). The JSON-LD builder caps + drops any without a real author/body, so the full
    // visible list is safe to pass; an unreviewed product yields no Review nodes.
    reviews: reviews.latest.map((r) => ({
      author: r.author?.displayName ?? null,
      rating: r.rating,
      body: r.body,
      datePublished: r.createdAt,
    })),
  })

  // ── THE BUY PANEL (design_handoff_marketplace_redesign §4) ────────────────────────────────────
  // Same islands, same checkout path: BuyButton, VariantPicker and ServiceBookingPicker are the
  // controls they were; only where they sit and how they read changed.
  const canCheckout = !connectOnly && !soldOut && !journeyPlan
  const plainBuy = canCheckout && !isService && !hasVariants
  const [moreItems, faces, networkRate] = await Promise.all([
    space
      ? listPublicSpaceCatalog(space.id).then((all) =>
          all.filter((p) => p.id !== product.id && !p.journeyPlanId && (p.marketPublished || storefrontPublished)).slice(0, 3),
        )
      : Promise.resolve([]),
    product.ownerKind === 'profile'
      ? sellerFaces([{ kind: 'profile', profileId: product.ownerProfileId, spaceId: null }])
      : Promise.resolve(new Map<string, { name: string; avatar: string | null }>()),
    canCheckout ? resolvedNetworkRate() : Promise.resolve(null),
  ])
  const feeBps = canCheckout && space ? await spaceNetworkBps(space.plan, space.id, networkRate ?? undefined) : 0

  const sellerName =
    product.ownerKind === 'platform'
      ? 'Frequency'
      : space
        ? space.brandName?.trim() || space.name
        : faces.get(`profile:${product.ownerProfileId}`)?.name ?? sellerContact?.displayName ?? 'the seller'
  // A member goes by first name ("Message Dana"); a Space or the Store by its whole name.
  const sellerFirst = space || product.ownerKind === 'platform' ? sellerName : sellerName.split(/\s+/)[0]
  const sellerRow =
    product.ownerKind === 'platform'
      ? { name: 'Frequency', avatar: '/brand/frequency/frequency-icon-round.png', meta: 'Made and sold by Frequency', action: { href: '/store', label: 'Visit Store' } }
      : space
        ? {
            name: sellerName,
            avatar: space.brandLogoUrl,
            tag: sellerVerified ? 'Verified' : null,
            meta: space.tagline ?? null,
            action: { href: `/spaces/${space.slug}/shop`, label: 'Visit shop' },
          }
        : {
            name: sellerName,
            avatar: faces.get(`profile:${product.ownerProfileId}`)?.avatar ?? null,
            meta: 'Member',
            action: sellerContact ? { href: `/people/${sellerContact.handle}`, label: 'View profile' } : null,
          }

  const stockLine =
    !isService && !hasVariants && !soldOut && typeof product.stock === 'number' && product.stock > 0
      ? product.stock <= 10
        ? `Only ${product.stock} left`
        : 'In stock'
      : null
  const delivery = journeyPlan ? null : readDelivery(product.productKind, product.metadata)
  // Design §4 content column: Details rows, then the "Delivery and returns" / "Booking and changes"
  // cards, both derived from what the seller saved (lib/commerce/listing-facts.ts), never invented.
  const facts = listingFacts({
    isService,
    productKind: product.productKind,
    condition: product.condition,
    category: product.category,
    delivery: delivery?.mode ?? null,
    durationMin: isService ? svc.durationMin ?? null : null,
    cancellationWindowHours: isService ? svc.cancellationWindowHours ?? null : null,
    canCheckout,
    sellerName,
  })
  const view = journeyPlan ? baseView : { ...baseView, details: facts.details }
  const trust = (
    <FqTrustLines
      lines={[
        ...(sellerVerified ? [{ icon: 'shield' as const, text: 'Verified seller' }] : []),
        ...(delivery ? [{ icon: 'check' as const, text: DELIVERY_PROMISE[delivery.mode] }] : []),
        ...(isService && svc.durationMin ? [{ icon: 'clock' as const, text: `${svc.durationMin} minutes` }] : []),
        ...(isService && svc.cancellationWindowHours
          ? [{ icon: 'check' as const, text: `Free cancellation up to ${svc.cancellationWindowHours} hours before` }]
          : []),
        ...(stockLine ? [{ icon: 'tag' as const, text: stockLine }] : []),
      ]}
    />
  )

  // The inquiry (design §4): the sand note, then Message <seller> opening the message box. A Space
  // listing reaches the Space's owner (resolveSellerId, LIVE-3305), so it is never a dead end.
  const inquiry = (note: string) => (
    <div className="mk-inquiry">
      <FqPanelNote>{note}</FqPanelNote>
      <ListingContactDialog
        targetKind="product"
        targetId={product.id}
        sellerName={sellerFirst}
        triggerLabel={`Message ${sellerFirst}`}
        viewerSignedIn={false}
        canOffer={false}
        highestOfferCents={null}
        revalidatePath={`/market/${product.id}`}
        triggerClassName="btn pa lg wide"
        prefill={`Hi ${sellerFirst}, is ${product.title} still available?`}
      />
    </div>
  )

  const control = journeyPlan ? null : isService ? (
    <div className="mk-control">
      {/* Pricing Options P2: a Choose-your-price service shows the buyer control (suggested anchor +
          optional floor). DISPLAY only, no charge (booking stays on its existing gated path). */}
      {svc.priceModel === 'choose' && (
        <div>
          <p className="mk-label">Name your price</p>
          <PriceInput price={serviceToPrice(product.priceCents, svc)} idPrefix={`svc-${product.id}`} />
        </div>
      )}
      {connectOnly ? (
        inquiry('No checkout on this listing. Message the seller to arrange payment and a time.')
      ) : (
        <ServiceBookingPicker productId={product.id} slots={slots} timezone={tz} contactOnly={svc.priceModel === 'contact'} />
      )}
    </div>
  ) : soldOut ? (
    <FqPanelNote>This one is sold out.</FqPanelNote>
  ) : connectOnly ? (
    inquiry('No checkout on this listing. Message the seller to arrange payment and pickup.')
  ) : hasVariants ? (
    <VariantPicker productId={product.id} priceCents={product.priceCents} currency={product.currency} variants={variants} cart={cartEnabled()} />
  ) : (
    // LIVE-220: the Market page is a discovery surface. proxy.ts stamps the product id on this path;
    // startCheckoutAction reads that cookie. Do not pass an entryPoint prop: a client argument is what
    // that row retired. `/store/[id]` is never stamped.
    <div className="mk-control">
      <BuyButton productId={product.id} priceLabel={priceLabel} label={`Buy · ${priceLabel}`} triggerClassName="btn pa lg wide" layer />
      {paypalOn ? <PayPalBuyButton productId={product.id} /> : null}
      {cartEnabled() ? <AddToCartButton productId={product.id} className="btn wide" /> : null}
    </div>
  )

  const money = canCheckout ? (
    <FqMoneyNote
      price={priceLabel}
      seller={sellerName}
      store={product.ownerKind === 'platform'}
      feeBps={feeBps}
      capCents={networkRate?.capCents ?? 0}
    />
  ) : null

  const barLabel = plainBuy ? `Buy · ${priceLabel}` : hasVariants ? 'Choose options' : isService ? 'Pick a time' : null

  return (
    <ViewerProvider>
      <ListingDetailTemplate
        view={view}
        // A Journey product's image set is generated, not curated: it is always exactly the cover,
        // so the solo gallery row would be the hero again.
        soloGalleryRow={!journeyPlan}
        rating={reviews.average != null && reviews.count > 0 ? { average: reviews.average, count: reviews.count } : null}
        soldOut={soldOut}
        heroMeta={trust}
        heroBuy={
          control ? (
            <ViewerOwnerSwap sellerHandle={sellerContact?.handle} editHref={`/market/manage/${product.id}`} allHref="/market/manage">{control}</ViewerOwnerSwap>
          ) : undefined
        }
        money={money}
        seller={sellerRow}
        bar={barLabel ? <FqBuyBar price={priceLabel} title={product.title} label={barLabel} /> : undefined}
        report={<ReportButton targetKind="product" targetId={product.id} />}
        more={
          moreItems.length > 0
            ? {
                title: `More from ${sellerName}`,
                body: (
                  <FqMoreRows
                    items={moreItems.map((p) => ({
                      href: `/market/${p.id}`,
                      title: p.title,
                      kicker: p.category ?? (isBookableServiceKind(p.productKind) ? 'Service' : 'Product'),
                      price: p.priceCents > 0 ? usd(p.priceCents, p.currency).replace(/\.00\b/, '') : 'Free',
                      image: p.images[0] ?? null,
                    }))}
                  />
                ),
              }
            : null
        }
        asideExtras={
          journeyPlan && !isService ? (
            <AtAGlanceCard
              plan={journeyPlan.plan}
              slug={journeyPlan.plan.slug}
              facts={journeyFacts(journeyPlan.items)}
              enrolled={false}
              canStart
              isAuthor={false}
              progress={null}
              cta={
                soldOut ? (
                  <p className="mk-smeta">Every seat is taken.</p>
                ) : (
                  <BuyButton
                    productId={product.id}
                    label="Get access"
                    priceLabel={priceLabel}
                    triggerClassName="btn pa lg wide" layer
                    doneTitle="You are in."
                    doneBody={`You are enrolled in ${journeyPlan.plan.title}. A receipt is on its way to your email.`}
                    doneHref={`/journeys/${journeyPlan.plan.slug}/learn`}
                  />
                )
              }
            />
          ) : undefined
        }
        comments={comments}
        canComment={false}
        canModerate={false}
        myProfileId={null}
        reviews={
          // Reviews follow Questions, per the Marketplace design's content order (LIVE-3317). A Journey
          // product shows them inside its sales page instead.
          product.journeyPlanId ? undefined : (
            <ProductReviews
              productId={product.id}
              productTitle={product.title}
              reviews={reviews}
              myReview={null}
              signedIn={false}
              canReview={false}
              canModerate={false}
              variant="listing"
            />
          )
        }
        footer={
          <>
            {/* THE SALES PAGE, for a Journey product (ADR-1398): derived live from the Journey this
                product sells. Renders nothing for every other product kind. Reviews sit inside it as
                proof; every other product shows them after Questions. */}
            {product.journeyPlanId ? (
              <JourneySalesBody
                planId={product.journeyPlanId}
                proof={
                  <ProductReviews
                    productId={product.id}
                    productTitle={product.title}
                    reviews={reviews}
                    myReview={null}
                    signedIn={false}
                    canReview={false}
                    canModerate={false}
                  />
                }
              />
            ) : (
              <>
                {facts.cards.length > 0 && (
                  <FqListingSection title={facts.cardsTitle}>
                    <FqInfoCards cards={facts.cards} />
                  </FqListingSection>
                )}
              </>
            )}
            {/* Airwaves (ADR-608, P1): any Recordings attached to this product, gated per viewer.
                Renders nothing when none are attached. Behind Suspense so it never blocks the detail. */}
            <Suspense fallback={null}>
              <AttachedRecordingsSection hostKind="product" hostId={product.id} compact />
            </Suspense>
          </>
        }
      />
    </ViewerProvider>
  )
}
