// The /walkthrough BODY on the Frequency design (owner 2026-12-02): the page a founder email's booking link
// opens. It is Daniel's page, not a Space: his photo and name on the left, the booking card on the right, and
// none of the Space chrome (no placeholder logo, tagline prompt, Check In, Follow or Space nav).
//
// The booking card is the SAME engine as every Space's Book page (BookingMember, the Frequency Space's
// walkthrough service), so availability, the rep turns, confirmations and the meeting link all still work. It is
// locked to the one service, with Daniel picked first under "With"; Feargal and Any available stay one tap away.
import { Suspense } from 'react'
import { getMyProfileId } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { BookingMember } from '@/modules/booking'
import { readPublicBookingSetup } from '@/lib/spaces/booking'
import { CREATOR_CALL_BOOKING_SLUG, CREATOR_CALL_SERVICE_ID, CREATOR_CALL_SPACE_SLUG } from '@/lib/events/creator-call'
import { FOUNDER_FROM_NAME } from '@/lib/crm/founder-outreach-copy'
import '@/app/themes/active/site-funnel'

const PORTRAIT = '/brand/frequency/photos/daniel-tyack.jpg'

// WHERE THE SERVICE LIVES (2026-12-02): the walkthrough is moving from the blank root Space to Daniel's real
// Frequency Space (/spaces/hq), and outreach stays keyed on the root. So the page finds the Space that actually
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
  if (!space) return <p className="fwk-empty">Booking is paused for a moment. Reply to my email and I&apos;ll send you times.</p>
  return (
    <BookingMember
      spaceId={space.id}
      slug={space.slug}
      ownerProfileId={space.ownerProfileId}
      startsAt={startsAt}
      only={{ serviceId: CREATOR_CALL_SERVICE_ID, hostName: FOUNDER_FROM_NAME }}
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
          <div className="fwk-who">
            {/* eslint-disable-next-line @next/next/no-img-element -- a fixed local portrait, already sized */}
            <img src={PORTRAIT} alt="Daniel Tyack" width={960} height={1440} className="fwk-photo" />
            <div className="fwk-name">
              <b>Daniel Tyack</b>
              <span>Founder, Frequency</span>
            </div>
          </div>
          <div className="label">
            <b>Frequency walkthrough</b>
          </div>
          <h1 className="h-xl">Grab 10 minutes with me.</h1>
          <p className="fn-lede">
            I&apos;m a local North County founder. Pick a time, and I&apos;ll show you around Frequency, set up your page
            with you, and answer anything you&apos;re wondering about.
          </p>
          <ul className="fwk-facts">
            <li>10 minutes on a video call</li>
            <li>The link comes with your confirmation</li>
            <li>Rather talk with Feargal? Choose Feargal under &ldquo;With&rdquo;</li>
          </ul>
        </div>
        <div className={`fwk-book ${signedIn ? 'theme-light-lock' : 'dark'}`} data-screen-label="02 Book">
          <Suspense fallback={<p className="fwk-empty">Loading times</p>}>
            <WalkthroughBooking startsAt={startsAt} />
          </Suspense>
        </div>
      </div>
    </section>
  )
}
