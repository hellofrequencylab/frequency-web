import Link from 'next/link'
import '@/app/themes/active/members-b'
import { JsonLd } from '@/components/json-ld'
import { ListingQna } from '@/components/marketplace/listing-qna'
import { ListingShareButton } from '@/components/marketplace/listing-share-button'
import { LISTING_CTA_COPY } from '@/components/marketplace/listing-marketing-cta'
import { ListingLocationMap } from '@/components/marketplace/listing-location-map'
import { ListingContactDialog } from '@/components/marketplace/listing-contact-dialog'
import { ViewerOwnerSwap } from '@/components/marketplace/viewer-owner-swap'
import { ListingClaimBox } from '@/components/marketplace/listing-claim-box'
import { MembersBody } from '@/components/frequency/members/shared/members-body'
import { FqIcon } from '@/components/frequency/icon'
import type { ListingDetailView } from '@/lib/listings-shared/detail-view'
import { listingCanonicalPath, listingJsonLd } from '@/lib/listings-shared/listing-seo'
import type { ListingComment } from '@/lib/marketplace/listing-comments'
import type { OfferTargetKind } from '@/lib/marketplace/listing-offers'
import { relativeTime } from '@/lib/utils'
import {
  FqDetails,
  FqListingPage,
  FqListingSection,
  FqPanelHead,
  FqPanelNote,
  FqSellerRow,
} from './listing-layout'

// A MARKETPLACE LISTING (design_handoff_marketplace_redesign §4, 2026-12-07). One template for the
// Market, Classifieds and Housing: "Back to <Area>", the gallery, a sticky buy panel (kicker, title,
// rating, price, trust lines, owner controls, the purchase control, "Where your money goes", the
// seller), then the content column (About, Details, the page's own sections, the pickup map,
// Questions, More from the seller, Report). The islands are the same as before (the Contact dialog
// with its offer, the claim box, Q&A, the share QR, the pickup map) and the JSON-LD stays.

const AREA: Record<ListingDetailView['vertical'], string> = { market: 'Market', classifieds: 'Classifieds', housing: 'Housing' }

export function FqListingDetail({
  view,
  comments,
  canComment,
  canModerate,
  myProfileId,
  children,
  footer,
  reviews,
  contactNote,
  ownerControls,
  claimToken,
  soloGalleryRow = true,
  asideExtras,
  heroBuy,
  heroMeta,
  rating,
  soldOut,
  money,
  seller,
  more,
  report,
  bar,
}: {
  view: ListingDetailView
  comments: ListingComment[]
  canComment: boolean
  canModerate: boolean
  myProfileId: string | null
  children?: React.ReactNode
  footer?: React.ReactNode
  /** Buyer reviews, placed after Questions as the design orders them (LIVE-3317). */
  reviews?: React.ReactNode
  contactNote?: React.ReactNode
  ownerControls?: React.ReactNode
  claimToken?: string | null
  soloGalleryRow?: boolean
  asideExtras?: React.ReactNode
  /** The purchase control in the buy panel (Buy, variants, booking, or a sold-out / inquiry note). */
  heroBuy?: React.ReactNode
  /** Trust lines under the price: the verified seller, the delivery promise, a service's terms. */
  heroMeta?: React.ReactNode
  rating?: { average: number; count: number } | null
  soldOut?: boolean
  /** "Where your money goes", only when the listing can check out. */
  money?: React.ReactNode
  /** The seller row when the view has no member seller (a Space or Frequency). */
  seller?: { name: string; avatar: string | null; tag?: string | null; meta?: string | null; action?: { href: string; label: string } | null } | null
  /** "More from <Seller>" rows. */
  more?: { title: string; body: React.ReactNode } | null
  /** "Report this listing", at the foot of the content column. */
  report?: React.ReactNode
  /** The phone's sticky buy bar. */
  bar?: React.ReactNode
}) {
  const detailPath = listingCanonicalPath(view)
  const editHref = view.action?.kind === 'edit' ? view.action.href : null
  const sellerFirst = view.seller?.displayName.split(/\s+/)[0] || 'the seller'
  const gallery =
    view.primaryImage && (soloGalleryRow || view.galleryImages.length > 0) ? [view.primaryImage, ...view.galleryImages] : view.galleryImages
  const images = gallery.length > 0 ? gallery : view.primaryImage ? [view.primaryImage] : []
  const showContact = !view.isOwner && !!view.sellerProfileId
  const jsonLd = listingJsonLd(view)
  const cta = LISTING_CTA_COPY[view.vertical]
  const place = [view.locationLabel, relativeTime(view.createdAt)].filter(Boolean).join(' · ')
  const kicker = [AREA[view.vertical], view.categoryLabel].filter(Boolean).join(' · ')
  const price = view.priceLabel || view.priceFallback || 'On request'

  const sellerRow = seller
    ? seller
    : view.seller
      ? {
          name: view.seller.displayName,
          avatar: view.seller.avatarUrl,
          meta: view.isOwner ? 'Your listing' : place || null,
          action: view.isOwner ? null : { href: `/people/${view.seller.handle}`, label: 'View profile' },
        }
      : null

  // The purchase control: the page's own (Buy, variants, booking), else the claim box on a seeded
  // listing, else the inquiry (a sand note, then Message <First name>).
  const control = heroBuy ? (
    heroBuy
  ) : claimToken ? (
    <ListingClaimBox
      token={claimToken}
      signedIn={!!myProfileId}
      signInHref={`/sign-in?next=${encodeURIComponent(`${detailPath}?claim=${claimToken}`)}`}
    />
  ) : showContact ? (
    <ViewerOwnerSwap sellerHandle={view.seller?.handle} editHref={`/${view.vertical}/${view.id}/edit`} allHref={`/${view.vertical}#your-listings`}>
      <div className="mk-inquiry">
        {contactNote && <FqPanelNote>{contactNote}</FqPanelNote>}
        <ListingContactDialog
          targetKind={view.commentTargetKind as OfferTargetKind}
          targetId={view.id}
          sellerName={sellerFirst}
          triggerLabel={`Message ${sellerFirst}`}
          viewerSignedIn={!!myProfileId}
          // Offers stay hidden until the owner decides: nobody can withdraw or decline one yet, and the box shows the
          // highest to every buyer.
          canOffer={false}
          highestOfferCents={view.highestOfferCents}
          revalidatePath={detailPath}
          triggerClassName="btn pa lg wide"
        />
      </div>
    </ViewerOwnerSwap>
  ) : contactNote ? (
    <FqPanelNote>{contactNote}</FqPanelNote>
  ) : null

  return (
    <MembersBody className="fqm-lst">
      {jsonLd.length > 0 && <JsonLd data={jsonLd} />}
      <FqListingPage
        back={view.back}
        images={images}
        soldOut={soldOut}
        title={view.title}
        bar={bar}
        panel={
          <>
            <FqPanelHead
              kicker={kicker}
              title={view.title}
              rating={rating}
              price={price}
              priceNote={view.terms}
              extra={
                <div className="mk-headrow">
                  {view.status && <span className="mk-pill sand">{view.status}</span>}
                  <ListingShareButton path={detailPath} title={view.title} sharerProfileId={myProfileId} className="btn sm quiet" />
                </div>
              }
            />
            {heroMeta}
            {(ownerControls || (view.isOwner && editHref)) && (
              <div className="mk-owner">
                {view.isOwner && editHref && (
                  <Link className="btn sm" href={editHref}>
                    <FqIcon name="edit" />
                    Edit listing
                  </Link>
                )}
                {ownerControls}
              </div>
            )}
            {asideExtras}
            {control}
            {money}
            {sellerRow && <FqSellerRow {...sellerRow} />}
          </>
        }
      >
        {(children || view.description) && (
          <FqListingSection title="About">
            {view.description && <p className="mk-about">{view.description}</p>}
            {children}
          </FqListingSection>
        )}
        {view.details.length > 0 && (
          <FqListingSection title="Details">
            <FqDetails rows={view.details.map((d) => ({ label: d.label, value: d.value }))} />
          </FqListingSection>
        )}
        {footer}
        {view.pickup && (
          <FqListingSection title={view.pickup.precise ? 'Pickup location' : 'Pickup area'}>
            <ListingLocationMap
              lat={view.pickup.lat}
              lng={view.pickup.lng}
              areaLabel={view.pickup.areaLabel}
              precise={view.pickup.precise}
              exactAddress={view.pickup.exactAddress}
            />
          </FqListingSection>
        )}
        <FqListingSection title="Questions">
          <ListingQna
            targetKind={view.commentTargetKind}
            targetId={view.id}
            revalidatePath={detailPath}
            comments={comments}
            canPost={canComment}
            canModerate={canModerate}
            myProfileId={myProfileId}
            isOwner={view.isOwner}
            ownerHandle={view.seller?.handle}
            bare
          />
        </FqListingSection>
        {reviews}
        {more && <FqListingSection title={more.title}>{more.body}</FqListingSection>}
        <div className="mk-foot">
          {report}
          {!view.isOwner && (
            <Link className="mk-quiet-link" href={cta.href}>
              <FqIcon name="plus" />
              {cta.cta}
            </Link>
          )}
        </div>
      </FqListingPage>
    </MembersBody>
  )
}
