import { readPublicBookingSetup } from '@/lib/spaces/booking'
import { durationLabel, whereLabel } from '@/lib/spaces/booking-format'
import { servicePriceLabel, type ServicePriceMode } from '@/lib/spaces/booking-terms'

// THE SPACE BOOK PAGE IN THE WALKTHROUGH SHAPE (owner 2026-12-04: "I really like the booking page (schedule 15 min
// walkthrough). Do we have the same vibes / interface for spaces booking?"). Every Space that takes bookings gets
// the /walkthrough layout on its Book tab: a compact head (a small label, a large heading in the Space's own
// heading face, one line of promise and the facts as chips), then the booking card full width so the picker has
// room for its details | month | times columns, then who runs it as a small avatar under the card.
//
// It is themed by the Space, not by Frequency: every color and face is a token (`font-section` resolves the Space
// theme's heading face, the chips and the card ride the Space accent), so a Nocturne Space and a New World Space
// each read as themselves. The booking engine inside is unchanged (BookingMember).
//
// COPY: plain camp-counselor voice, no em/en dashes, no narrated feelings (CONTENT-VOICE §10). Tokens only.

/** The chips under the heading: the service's length, price and where it happens, when the Space books ONE
 *  service. With several, the head stays general (a visitor can switch services inside the card, and the head
 *  must never name a service they moved off), and the card's details column carries each one's facts. */
function bookingFacts(
  services: { durationMinutes: number; priceCents?: number | null; priceMode?: ServicePriceMode; location?: Parameters<typeof whereLabel>[0] | null }[],
): string[] {
  const one = services.length === 1 ? services[0] : null
  if (!one) return []
  const facts = [durationLabel(one.durationMinutes)]
  const price = servicePriceLabel(one)
  if (price) facts.push(price)
  // A chip is short: a call says what kind it is (the link or number comes with the confirmation), a place names it.
  if (one.location?.kind === 'video') facts.push('Video call', 'Link in your confirmation')
  else if (one.location?.kind === 'phone') facts.push('Phone call')
  else if (one.location) facts.push(whereLabel(one.location))
  return facts
}

export async function BookingFocus({
  spaceId,
  brandName,
  logoUrl,
  children,
}: {
  spaceId: string
  brandName: string
  logoUrl: string | null
  children: React.ReactNode
}) {
  const setup = await readPublicBookingSetup(spaceId).catch(() => null)
  const services = setup?.services ?? []
  const one = services.length === 1 ? services[0] : null
  const facts = bookingFacts(services)
  const title = one ? one.name : `Book a time with ${brandName}.`
  const lede = one?.description?.trim() || 'Pick a day and a time that suits you. Your confirmation comes by email.'

  return (
    <section className="space-y-6 sm:space-y-8" data-booking-focus>
      <header className="max-w-3xl px-1">
        <p className="eyebrow text-primary-strong">Book with {brandName}</p>
        {/* A heading by role, not an <h2>: the Space page caps every h2/h3.font-section at its section size
            ([data-space-page] in the theme), and this one is the page's lead line at the /walkthrough size. */}
        <div
          role="heading"
          aria-level={2}
          className="mt-3 text-balance font-section text-display-h3 font-bold leading-tight tracking-tight text-text sm:text-display-h2"
        >
          {title}
        </div>
        <p className="mt-3 max-w-prose text-body text-muted">{lede}</p>
        {facts.length > 0 ? (
          <ul className="mt-4 flex flex-wrap gap-2" aria-label="About this booking">
            {facts.map((fact) => (
              <li
                key={fact}
                className="inline-flex h-8 items-center gap-2 rounded-pill border border-primary/30 bg-primary/10 px-3.5 text-body-sm text-text"
              >
                <span aria-hidden className="h-1.5 w-1.5 rounded-pill bg-primary" />
                {fact}
              </li>
            ))}
          </ul>
        ) : null}
      </header>

      <div className="min-w-0 rounded-card border border-border bg-surface p-4 lift-2 sm:p-6 lg:p-8" data-booking-card>
        {children}
      </div>

      <div className="flex items-center gap-3 px-1 text-body-sm text-muted">
        {logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- a stored upload, never through /_next/image (PERF-012)
          <img src={logoUrl} alt="" width={32} height={32} className="h-8 w-8 rounded-pill object-cover ring-2 ring-surface" />
        ) : null}
        <span>Run by {brandName}</span>
      </div>
    </section>
  )
}
