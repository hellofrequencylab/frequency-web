import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getMyProfileId } from '@/lib/auth'
import { loadEventListing } from '@/lib/commerce/ticket-projection'
import { TICKETS_NOT_READY } from '@/lib/events/ticket-eligibility'
import { TicketButton } from '@/app/(main)/events/[slug]/ticket-button'
import { FqIcon } from '@/components/frequency/icon'
import {
  FqDetails,
  FqInfoCards,
  FqListingPage,
  FqListingSection,
  FqPanelHead,
  FqPanelNote,
  FqSellerRow,
  FqTrustLines,
} from '@/components/frequency/members/marketplace/listing-layout'
import { FqBuyBar } from '@/components/frequency/members/marketplace/listing-gallery'

// A TICKETED EVENT AS A MARKETPLACE LISTING (design_handoff_marketplace_redesign §3.3 and §4; Daniel's
// ruling 2026-12-07: tickets are bought here, with the existing ticket checkout, and a view of this
// page does not stamp discovery). The buy panel mounts the same TicketButton the event page does, so
// every tier, the membership lock, the sales window and the on-page checkout behave exactly as there.
// The event page (/events/<slug>) stays the canonical page for the event and its SEO.

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  return { title: 'Event tickets', robots: { index: false, follow: true }, alternates: { canonical: `/events/${slug}` } }
}

function when(iso: string): string {
  const d = new Date(iso)
  const day = d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' })
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).replace(':00', '')
  return `${day} · ${time}`
}

const dollars = (cents: number) => (Number.isInteger(cents / 100) ? `$${cents / 100}` : `$${(cents / 100).toFixed(2)}`)

export default async function MarketEventPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const viewer = await getMyProfileId()
  const ev = await loadEventListing(slug, viewer)
  if (!ev) notFound()

  const fixedPrices = new Set(ev.tiers.filter((t) => t.pricingMode === 'fixed').map((t) => t.priceCents))
  const single = ev.tiers.length <= 1 && fixedPrices.size <= 1
  const price = ev.fromCents == null ? 'Free' : ev.fromCents === 0 ? 'Free' : `${single ? '' : 'From '}${dollars(ev.fromCents)}`
  const spots = ev.spotsLeft != null && ev.capacity ? `${ev.spotsLeft} of ${ev.capacity} spots left` : null
  const place = [ev.venue, ev.city].filter(Boolean).join(', ')

  const control = ev.ownsTicket ? (
    <FqPanelNote>You have a ticket. It is on the event page and in your email.</FqPanelNote>
  ) : ev.soldOut ? (
    <FqPanelNote>This one is sold out.</FqPanelNote>
  ) : ev.hostPayoutReady ? (
    <div className="mk-ticket">
      <TicketButton
        eventId={ev.id}
        priceLabel={ev.priceLabel}
        tiers={ev.tiers.length ? ev.tiers : undefined}
        membershipSpace={ev.membershipSpace}
        viewerIsSpaceMember={ev.viewerIsSpaceMember}
        viewerSpaceTierId={ev.viewerSpaceTierId}
        eventSlug={ev.slug}
      />
    </div>
  ) : (
    <FqPanelNote>{TICKETS_NOT_READY}</FqPanelNote>
  )

  return (
    <FqListingPage
      back={{ href: '/market/events', label: 'Events' }}
      images={ev.images}
      soldOut={ev.soldOut}
      title={ev.title}
      bar={!ev.soldOut && !ev.ownsTicket && ev.hostPayoutReady ? <FqBuyBar price={price} title={ev.title} label="Get tickets" /> : undefined}
      panel={
        <>
          <FqPanelHead kicker={['Events', ev.host?.name].filter(Boolean).join(' · ')} title={ev.title} price={price} priceNote={price === 'Free' ? null : 'per ticket, all in'} />
          <FqTrustLines
            lines={[
              { icon: 'clock' as const, text: when(ev.startsAt) },
              ...(place ? [{ icon: 'pin' as const, text: place }] : []),
              ...(spots ? [{ icon: 'ticket' as const, text: spots }] : []),
            ]}
          />
          {control}
          {ev.host && (
            <FqSellerRow
              name={ev.host.name}
              avatar={ev.host.avatar}
              meta="Host"
              action={ev.host.href ? { href: ev.host.href, label: ev.host.spaceSlug ? 'Visit Space' : 'View profile' } : null}
            />
          )}
        </>
      }
    >
      {ev.description && (
        <FqListingSection title="About">
          <p className="mk-about">{ev.description}</p>
        </FqListingSection>
      )}
      <FqListingSection title="Details">
        <FqDetails
          rows={[
            { label: 'When', value: when(ev.startsAt) },
            ...(place ? [{ label: 'Where', value: place }] : []),
            ...(ev.host ? [{ label: 'Hosted by', value: ev.host.name }] : []),
            ...(spots ? [{ label: 'Spots', value: spots }] : []),
          ]}
        />
      </FqListingSection>
      <FqListingSection title="Tickets and refunds">
        <FqInfoCards
          cards={[
            { icon: 'ticket', title: 'Your ticket', body: 'It comes by email with a calendar file, and it stays on the event page.' },
            { icon: 'message', title: 'Refunds', body: `Refunds are issued by ${ev.host?.name ?? 'the host'}. Message them if your plans change.` },
          ]}
        />
      </FqListingSection>
      <Link className="mk-quiet-link" href={`/events/${ev.slug}`}>
        <FqIcon name="event" />
        See the full event page
      </Link>
    </FqListingPage>
  )
}
