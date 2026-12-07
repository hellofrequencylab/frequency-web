import type { ReactNode } from 'react'
import { MembersBody } from '@/components/frequency/members/shared/members-body'
import {
  FqDetails,
  FqListingPage,
  FqListingSection,
  FqMoneyNote,
  FqPanelHead,
  FqPanelNote,
  FqSellerRow,
  FqTrustLines,
} from './listing-layout'
import { FqBuyBar } from './listing-gallery'

// A FREQUENCY STORE PRODUCT (the public /store/<id> page) on the Marketplace listing page
// (design_handoff_marketplace_redesign §4): gallery, a sticky buy panel with "Buy · $X" and the
// Store's "Where your money goes" (no marketplace fee), then About, Details and Reviews. The page
// keeps its reads, its Product JSON-LD and its Buy button; the button arrives as `buy`, so the
// checkout path is the page's own and this file never touches it.

export function FqStoreProduct({
  structuredData,
  title,
  priceLabel,
  category,
  description,
  images,
  coverUrl,
  soldOut,
  buy,
  rating,
  delivery,
  stockLine,
  reviews,
}: {
  structuredData: ReactNode
  title: string
  priceLabel: string
  category: string | null
  description: string | null
  images: string[]
  /** The hero photo when the product has none: the operator's /store cover, else none. */
  coverUrl: string | null
  soldOut: boolean
  /** The page's own purchase control (the Buy button), null when sold out. */
  buy: ReactNode
  rating?: { average: number; count: number } | null
  /** The delivery promise, verbatim from lib/commerce/delivery.ts. */
  delivery?: string | null
  /** "Only N left" or "In stock", when stock is tracked. */
  stockLine?: string | null
  reviews?: ReactNode
}) {
  const gallery = images.length > 0 ? images : coverUrl ? [coverUrl] : []
  return (
    <MembersBody className="fqm-lst">
      {structuredData}
      <FqListingPage
        // The /store index is members-only and 307s a signed-out visitor, so the way back is the
        // public Discover hub (SCAN-786).
        back={{ href: '/discover', label: 'Discover' }}
        images={gallery}
        soldOut={soldOut}
        title={title}
        bar={soldOut ? undefined : <FqBuyBar price={priceLabel} title={title} label={`Buy · ${priceLabel}`} />}
        panel={
          <>
            <FqPanelHead
              kicker={['Frequency Store', category].filter(Boolean).join(' · ')}
              title={title}
              rating={rating}
              price={priceLabel}
            />
            <FqTrustLines
              lines={[
                ...(delivery ? [{ icon: 'check' as const, text: delivery }] : []),
                ...(stockLine ? [{ icon: 'tag' as const, text: stockLine }] : []),
              ]}
            />
            {soldOut ? <FqPanelNote>This one is sold out.</FqPanelNote> : <div className="mk-control">{buy}</div>}
            {!soldOut && <FqMoneyNote price={priceLabel} seller="Frequency" store feeBps={0} capCents={0} />}
            <FqSellerRow
              name="Frequency"
              avatar="/brand/frequency/frequency-icon-round.png"
              meta="Made and sold by Frequency"
            />
          </>
        }
      >
        {description && (
          <FqListingSection title="About">
            <p className="mk-about">{description}</p>
          </FqListingSection>
        )}
        <FqListingSection title="Details">
          <FqDetails
            rows={[
              { label: 'Price', value: priceLabel },
              ...(category ? [{ label: 'Category', value: category }] : []),
              { label: 'Availability', value: soldOut ? 'Sold out' : 'In stock' },
            ]}
          />
        </FqListingSection>
        {reviews}
      </FqListingPage>
    </MembersBody>
  )
}
