import { planPreview } from '@/lib/apps/local-pricing'
import { HOME_TZ } from '@/lib/time/home-zone'
import { redirect } from 'next/navigation'
import { FocusTemplate } from '@/components/templates'
import { getCallerProfile } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { founderSeatFor, founderSeatsTaken, startOperatorOffer } from '@/lib/offers/operator-offer-server'
import { BETA_ENDS_LABEL } from '@/lib/core/beta-notices'
import { BillingBody } from '../spaces/[slug]/settings/billing/billing-body'
import { StatCard } from '@/components/ui/stat-card'
import { FOUNDING_YEAR, founderSeatsLeft, foundingYearOpen } from '@/lib/billing/founding-year'
import { collectiveFoundingOpen, COLLECTIVE_FOUNDING_ENDS_LABEL } from '@/lib/pricing/beta'
import { WELCOME_OFFER } from '@/lib/offers/operator-offer'

// THE BETA OFFER, full page. Reached automatically once a new Space owner has built something, and from
// the countdown strip afterwards. Opening it starts the person's clock (once, ever); the plan ladder
// below is the Space's own billing ladder, so every package (Business, Collective, Network, Non Profit)
// checks out through the same Stripe prices and the same rate lock as everywhere else. Once the clock
// has run out the offer is gone: this page sends the person to their Space's plain plan page.

export const metadata = {
  title: 'Your offer',
  robots: { index: false, follow: false },
}

export default async function OfferPage({ searchParams }: { searchParams: Promise<{ space?: string }> }) {
  const caller = await getCallerProfile()
  if (!caller) redirect('/sign-in?next=/offer')
  if (planPreview) redirect('/pricing')

  const { space: requested } = await searchParams
  const db = await createClient()
  const { data: spaces } = await db
    .from('spaces')
    .select('id, slug, name')
    .eq('owner_profile_id', caller.id)
    .order('created_at', { ascending: true })
  const mine = spaces ?? []
  const space = mine.find((s) => s.slug === requested) ?? mine[0]
  if (!space) redirect('/spaces/new')

  // Before the Founding close the page is open to every owner and the deadline is the shared one
  // (owner 2026-12-01): no personal clock starts here. After it, the personal clock decides.
  const sharedDeadline = collectiveFoundingOpen()
  const offer = sharedDeadline ? null : await startOperatorOffer(caller.id)
  if (offer && offer.status !== 'live') redirect(`/spaces/${space.slug}/settings/billing`)

  // THE FOUNDER SEATS (LIVE-2542, owner 2026-11-23: "150, numbered and visible"). Both reads fail safe to
  // null, which hides the count rather than printing a number we could not read.
  const [taken, mySeat] = await Promise.all([founderSeatsTaken(), founderSeatFor(space.id)])

  const endsLabel =
    offer && offer.status === 'live'
      ? new Date(offer.endsAtMs).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: HOME_TZ })
      : `${COLLECTIVE_FOUNDING_ENDS_LABEL}, 2027 at 11:59 PM`

  return (
    <FocusTemplate
      eyebrow={sharedDeadline ? 'Founding offer' : 'Welcome offer'}
      title={`${space.name} is ready. Keep it going.`}
      description={
        sharedDeadline
          ? `This offer window closes ${endsLabel} Pacific. The beta runs through ${BETA_ENDS_LABEL}, 2027. Review the current plan options, prices and fees below. Founding Member recognition is free; Founding Year is a separate paid first-year offer. Check /pricing for current Founding Year availability, eligibility and terms.`
          : `Your welcome offer: ${WELCOME_OFFER.line}. It is taken off at checkout and closes ${endsLabel} Pacific. After the first year your plan renews at its regular price. The plans and prices below are before the discount.`
      }
      back={{ href: `/spaces/${space.slug}`, label: 'Back to your Space' }}
      width="wide"
    >
      <FounderSeats taken={taken} mySeat={mySeat} />
      <BillingBody slug={space.slug} />
    </FocusTemplate>
  )
}

/** This Space's own Founder seat, or a plain line once every seat is taken. No running count: the owner
 *  card of 2026-12-11 ("Founding Year only, rest below") took the seat counter off, because a low count
 *  read as no demand. */
function FounderSeats({ taken, mySeat }: { taken: number | null; mySeat: number | null }) {
  if (taken === null) return null
  const cap = FOUNDING_YEAR.seatCap
  const full = founderSeatsLeft(taken) <= 0 || !foundingYearOpen()
  if (!mySeat && !full) return null
  return (
    <section aria-label="Seats for Founders" className="mb-6 max-w-sm">
      <StatCard
        label="Founders"
        value={mySeat ? `Seat ${mySeat}` : 'Closed'}
        detail={mySeat ? 'Your Space is one of the Founders.' : `All ${cap} seats for Founders are taken.`}
      />
    </section>
  )
}
