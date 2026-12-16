// The /walkthrough BODY on the Frequency design (owner 2026-12-02): a plain Frequency site page, "Book a 15-minute
// Frequency walkthrough". Not a person's page and not a Space or account page: no profile, no Space chrome (no
// placeholder logo, tagline prompt, Check In, Follow or Space nav). The promise on the left, the booking card on
// the right, and the two people who run it shown as optional picks.
//
// The booking card is the SAME engine as every Book page (BookingMember on the walkthrough service), so
// availability, the rep turns, confirmations and the meeting link all still work. It is locked to the one service
// and opens on Any available. Daniel Tyack is the one host (owner 2026-12-03: Feargal removed from the walkthrough).
import { Suspense } from 'react'
import { getMyProfileId } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { BookingMember } from '@/modules/booking'
import { readPublicBookingSetup } from '@/lib/spaces/booking'
import {
  CREATOR_CALL_BOOKING_SLUG,
  CREATOR_CALL_PATH,
  CREATOR_CALL_SERVICE_ID,
  CREATOR_CALL_SPACE_SLUG,
  WALKTHROUGH_OPTIONS,
  type WalkthroughOption,
} from '@/lib/events/creator-call'
import '@/app/themes/active/site-funnel'

// The host, linked to his member profile (owner 2026-12-03: Feargal removed; danieltyack is the service's
// only host in production, so the avatars match who can actually be booked).
const GUIDES = [
  { name: 'Daniel Tyack', handle: 'danieltyack', role: 'Founder', photo: '/brand/frequency/photos/boc-guide-daniel.jpg' },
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

export async function WalkthroughBooking({ startsAt, option }: { startsAt: string | null; option: WalkthroughOption }) {
  const space = await walkthroughSpace(await getMyProfileId())
  if (!space) return <p className="fwk-empty">Booking is paused for a moment. Reply to our email and we&apos;ll send you times.</p>
  // BOOK-033: a longer length books its own service (the engine slices times by its duration). A length whose
  // service is missing or paused falls back to the 15-minute overview rather than an empty card.
  const setup = option.serviceId === CREATOR_CALL_SERVICE_ID ? null : await readPublicBookingSetup(space.id).catch(() => null)
  const longer = setup?.services.some((s) => s.id === option.serviceId) ? option.serviceId : null
  if (!longer) {
    return (
      <BookingMember
        spaceId={space.id}
        slug={space.slug}
        ownerProfileId={space.ownerProfileId}
        startsAt={option.serviceId === CREATOR_CALL_SERVICE_ID ? startsAt : null}
        only={{ serviceId: CREATOR_CALL_SERVICE_ID }}
      />
    )
  }
  return <BookingMember spaceId={space.id} slug={space.slug} ownerProfileId={space.ownerProfileId} startsAt={startsAt} only={{ serviceId: longer }} />
}

/** The `?length=` link for one option, carrying the visit's other query values (utm_*), never `at` (a time
 *  offered for one length is not a time for another). 15 minutes is the bare page. */
function lengthHref(option: WalkthroughOption, carry: Record<string, string>): string {
  const out = new URLSearchParams()
  for (const [k, v] of Object.entries(carry)) if (k !== 'at' && k !== 'length') out.set(k, v)
  if (option.minutes !== 15) out.set('length', String(option.minutes))
  const qs = out.toString()
  return qs ? `${CREATOR_CALL_PATH}?${qs}` : CREATOR_CALL_PATH
}

/** `signedIn` picks the booking card's palette to match the surface the layout chose: the app's dark tokens on
 *  the Stage (a visitor), the always-light lock on Commons (a member, even one whose app is in dark mode).
 *
 *  LAYOUT (owner 2026-12-02, "make this page look good"): a compact header (label, a heading sized to two lines,
 *  the promise and the facts), then the booking card full width below it, and the team as small avatars under the card (owner: not at the top), so the picker has room
 *  for its details | month | times columns instead of being squeezed into half the page. */
export function FrequencyWalkthrough({
  startsAt = null,
  signedIn = false,
  option = WALKTHROUGH_OPTIONS[0],
  carry = {},
}: {
  startsAt?: string | null
  signedIn?: boolean
  /** BOOK-033: the length picked with the toggle (15 by default, the advertised one). */
  option?: WalkthroughOption
  /** The visit's other query values, kept on the toggle's links. */
  carry?: Record<string, string>
}) {
  return (
    <section className="fwk" data-screen-label="01 Walkthrough">
      {/* top pinned in px (LIVE-3519): the aura's inset is a % of the section, so it moved every time the booking card
          grew below it, a 0.24 layout shift on a phone. A fixed top keeps the same glow and never moves. */}
      <div className="fq-aura" style={{ '--fq-aura-opacity': 0.18, top: '-8rem' } as React.CSSProperties} aria-hidden="true" />
      <div className="wrap fwk-wrap">
        <header className="fwk-head">
          <div className="fwk-copy">
            <div className="label">
              <b>Frequency walkthrough</b>
            </div>
            <h1 className="fwk-title">{option.title}</h1>
            <p className="fwk-lede">{option.lede}</p>
            {/* LIVE-3644 (owner 2026-12-11, "take out any extra stuff"): the length, video call and link chips repeated the
                booking card beside them, so they are cut. */}
            <div className="fwk-cover">
              <p className="fwk-cover-label">What we&apos;ll cover</p>
              <ul>
                {option.cover.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
            <nav className="fwk-len" aria-label="Walkthrough length">
              <span className="fwk-len-label">{option.minutes === 15 ? 'Want more time?' : 'Session length'}</span>
              <span className="fwk-len-seg">
                {WALKTHROUGH_OPTIONS.map((o) => (
                  <a
                    key={o.minutes}
                    href={lengthHref(o, carry)}
                    aria-current={o.minutes === option.minutes ? 'page' : undefined}
                    className="fwk-len-opt"
                  >
                    {o.label}
                  </a>
                ))}
              </span>
            </nav>
          </div>
        </header>
        <div className={`fwk-book ${signedIn ? 'theme-light-lock' : 'dark'}`} data-kit="members" data-screen-label="02 Book">
          <Suspense fallback={<p className="fwk-empty">Loading times</p>}>
            <WalkthroughBooking key={option.minutes} startsAt={startsAt} option={option} />
          </Suspense>
        </div>
        <div className="fwk-team" aria-label="Who runs the walkthrough">
          <span className="fwk-faces">
            {GUIDES.map((g) => (
              <a key={g.handle} href={`/people/${g.handle}`} title={g.name}>
                {/* eslint-disable-next-line @next/next/no-img-element -- fixed local photos, already sized */}
                <img src={g.photo} alt={g.name} width={800} height={800} className="fwk-photo" />
              </a>
            ))}
          </span>
          <span>Run by the Frequency team</span>
        </div>
      </div>
    </section>
  )
}
