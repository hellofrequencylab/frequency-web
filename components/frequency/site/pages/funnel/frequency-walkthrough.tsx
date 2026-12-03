// The /walkthrough BODY on the Frequency design (owner 2026-12-02): a plain Frequency site page, "Book a 15-minute
// Frequency walkthrough". Not a person's page and not a Space or account page: no profile, no Space chrome (no
// placeholder logo, tagline prompt, Check In, Follow or Space nav). The promise on the left, the booking card on
// the right, and the two people who run it shown as optional picks.
//
// The booking card is the SAME engine as every Book page (BookingMember on the walkthrough service), so
// availability, the rep turns, confirmations and the meeting link all still work. It is locked to the one service
// and opens on Any available; Daniel Tyack or Feargal Walsh by name stay one tap away.
import { Suspense } from 'react'
import { getMyProfileId } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { BookingMember } from '@/modules/booking'
import { readPublicBookingSetup } from '@/lib/spaces/booking'
import { CREATOR_CALL_BOOKING_SLUG, CREATOR_CALL_SERVICE_ID, CREATOR_CALL_SPACE_SLUG } from '@/lib/events/creator-call'
import '@/app/themes/active/site-funnel'

// The two hosts, each linked to their own member profile (owner 2026-12-02; handles verified in production:
// danieltyack and feargal are the profiles booked as the service's hosts).
const GUIDES = [
  { name: 'Daniel Tyack', handle: 'danieltyack', role: 'Founder', photo: '/brand/frequency/photos/boc-guide-daniel.jpg' },
  { name: 'Feargal Walsh', handle: 'feargal', role: 'Technology and member experience', photo: '/brand/frequency/photos/boc-guide-feargal.jpg' },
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
 *  the Stage (a visitor), the always-light lock on Commons (a member, even one whose app is in dark mode).
 *
 *  LAYOUT (owner 2026-12-02, "make this page look good"): a compact header (label, a heading sized to two lines,
 *  the promise, the facts and the two hosts), then the booking card full width below it, so the picker has room
 *  for its details | month | times columns instead of being squeezed into half the page. */
export function FrequencyWalkthrough({ startsAt = null, signedIn = false }: { startsAt?: string | null; signedIn?: boolean }) {
  return (
    <section className="fwk" data-screen-label="01 Walkthrough">
      <div className="fq-aura" style={{ '--fq-aura-opacity': 0.18 } as React.CSSProperties} aria-hidden="true" />
      <div className="wrap fwk-wrap">
        <header className="fwk-head">
          <div className="fwk-copy">
            <div className="label">
              <b>Frequency walkthrough</b>
            </div>
            <h1 className="fwk-title">Book a 15&#8209;minute Frequency walkthrough.</h1>
            <p className="fwk-lede">
              A quick video tour of Frequency. We&apos;ll set up your page with you and answer anything you&apos;re
              wondering about.
            </p>
            <ul className="fwk-facts">
              <li>15 minutes</li>
              <li>Video call</li>
              <li>Link in your confirmation</li>
            </ul>
          </div>
          <div className="fwk-hosts" aria-label="Who runs the walkthrough">
            <p className="fwk-hosts-label">Your hosts</p>
            {GUIDES.map((g) => (
              <a key={g.handle} className="fwk-host" href={`/people/${g.handle}`}>
                {/* eslint-disable-next-line @next/next/no-img-element -- fixed local photos, already sized */}
                <img src={g.photo} alt="" width={800} height={800} className="fwk-photo" />
                <span>
                  <b>{g.name}</b>
                  <span>{g.role}</span>
                </span>
              </a>
            ))}
            <p className="fwk-hosts-note">Pick whoever&apos;s free, or choose one of us.</p>
          </div>
        </header>
        <div className={`fwk-book ${signedIn ? 'theme-light-lock' : 'dark'}`} data-kit="members" data-screen-label="02 Book">
          <Suspense fallback={<p className="fwk-empty">Loading times</p>}>
            <WalkthroughBooking startsAt={startsAt} />
          </Suspense>
        </div>
      </div>
    </section>
  )
}
