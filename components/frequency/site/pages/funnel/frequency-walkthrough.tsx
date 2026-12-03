// The /walkthrough BODY on the Frequency design (owner 2026-12-02): a plain Frequency site page, "Book a 10-minute
// Frequency walkthrough". Not a person's page and not a Space or account page: no profile, no Space chrome (no
// placeholder logo, tagline prompt, Check In, Follow or Space nav). The promise on the left, the booking card on
// the right, and the two people who run it shown as optional picks.
//
// The booking card is the SAME engine as every Book page (BookingMember on the walkthrough service), so
// availability, the rep turns, confirmations and the meeting link all still work. It is locked to the one service
// and opens on Any available; Daniel or Feargal by name stay one tap away.
import { Suspense } from 'react'
import { getMyProfileId } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { BookingMember } from '@/modules/booking'
import { readPublicBookingSetup } from '@/lib/spaces/booking'
import { CREATOR_CALL_BOOKING_SLUG, CREATOR_CALL_SERVICE_ID, CREATOR_CALL_SPACE_SLUG } from '@/lib/events/creator-call'
import '@/app/themes/active/site-funnel'

const GUIDES = [
  { name: 'Daniel', photo: '/brand/frequency/photos/boc-guide-daniel.jpg' },
  { name: 'Feargal', photo: '/brand/frequency/photos/boc-guide-feargal.jpg' },
]

// WHERE THE SERVICE LIVES (2026-12-02): the walkthrough is moving from the blank root Space to the hq
// Space (/spaces/hq), and outreach stays keyed on the root. So the page finds the Space that actually
// holds the walkthrough service, the real one first, rather than trusting one slug through the move.
const BOOKING_SPACE_SLUGS = [CREATOR_CALL_BOOKING_SLUG, CREATOR_CALL_SPACE_SLUG]

async function walkthroughSpace(viewerProfileId: string | null) {
  for (const slug of BOOKING_SPACE_SLUGS) {
    const space = await getVisibleSpaceBySlug(slug, viewerProfileId)
    if (!space) continue
    const setup = await readPublicBookingSetup(space.id).catch(() => null)
    if (setup?.services.some((s) => s.id === CREATOR_CALL_SERVICE_ID)) return space
  }
  return null
}

async function WalkthroughBooking({ startsAt }: { startsAt: string | null }) {
  const space = await walkthroughSpace(await getMyProfileId())
  if (!space) return <p className="fwk-empty">Booking is paused for a moment. Reply to our email and we&apos;ll send you times.</p>
  return (
    <BookingMember
      spaceId={space.id}
      slug={space.slug}
      ownerProfileId={space.ownerProfileId}
      startsAt={startsAt}
      only={{ serviceId: CREATOR_CALL_SERVICE_ID }}
    />
  )
}

/** `signedIn` picks the booking card's palette to match the surface the layout chose: the app's dark tokens on
 *  the Stage (a visitor), the always-light lock on Commons (a member, even one whose app is in dark mode). */
export function FrequencyWalkthrough({ startsAt = null, signedIn = false }: { startsAt?: string | null; signedIn?: boolean }) {
  return (
    <section className="fwk" data-screen-label="01 Walkthrough">
      <div className="fq-aura" style={{ '--fq-aura-opacity': 0.18 } as React.CSSProperties} aria-hidden="true" />
      <div className="wrap fwk-grid">
        <div className="fwk-copy">
          <div className="label">
            <b>Frequency walkthrough</b>
          </div>
          <h1 className="h-xl">Book a 10&#8209;minute Frequency walkthrough.</h1>
          <p className="fn-lede">
            A quick video tour of Frequency. We&apos;ll set up your page with you and answer anything you&apos;re wondering
            about.
          </p>
          <ul className="fwk-facts">
            <li>10 minutes on a video call</li>
            <li>The link comes with your confirmation</li>
            <li>Pick a time with whoever&apos;s free, or choose Daniel or Feargal</li>
          </ul>
          <div className="fwk-who" aria-label="Who runs the walkthrough">
            {GUIDES.map((g) => (
              // eslint-disable-next-line @next/next/no-img-element -- fixed local photos, already sized
              <img key={g.name} src={g.photo} alt={g.name} width={800} height={800} className="fwk-photo" />
            ))}
            <span className="fwk-name">Daniel and Feargal from the Frequency team</span>
          </div>
        </div>
        <div className={`fwk-book ${signedIn ? 'theme-light-lock' : 'dark'}`} data-kit="members" data-screen-label="02 Book">
          <Suspense fallback={<p className="fwk-empty">Loading times</p>}>
            <WalkthroughBooking startsAt={startsAt} />
          </Suspense>
        </div>
      </div>
    </section>
  )
}
