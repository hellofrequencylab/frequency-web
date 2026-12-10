// The one place the creator call link lives (LIVE-2651). It opens the free 15-minute "Frequency
// walkthrough" service (first on the Daniel Tyack Space, now on Frequency, see below), so a creator lands on that
// walkthrough and not on the Space's other services. Owner ruling 2026-12-01: every claimed event's
// next step is this call. Owner ruling 2026-12-02 (LIVE-2841): it is offered as a free 10-minute
// walkthrough with the Frequency team, not a call with one person. Change the service here, nowhere else.

// MOVED TO FREQUENCY (LIVE-2849, owner 2026-12-02): "I want them through Frequency but feature both Daniel Tyack
// and Feargal Walsh as a rep they can book with." The walkthrough is now a service on the Frequency Space, taken by
// turns by its reps (space_service_type_hosts), and the booker picks Any available or one rep by name. The old
// service on the Daniel Tyack Space stays for links already sent.

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://frequencylocal.com'

// BOOKED ON THE REAL FREQUENCY SPACE (LIVE-3015, owner 2026-12-02). #5893 put the walkthrough on the platform
// ROOT Space (slug `frequency`), a blank row that was never branded, so guests landed on a gray "F" and "Add a
// tagline". The branded Frequency Space is `hq` (HOUSE_SPACE_SLUG). Two slugs, two jobs:
//   CREATOR_CALL_SPACE_SLUG    the root Space: home of the founder sequences, the Deals and the CRM. Its /book
//                              page is never shown; it redirects to the booking Space (rootBookingRedirect),
//                              so CREATOR_CALL_PATH and every link already sent keep working.
//   CREATOR_CALL_BOOKING_SLUG  where a guest actually books and sees the page: the branded `hq` Space.
// creator-call.test.ts fails if the booking slug ever points back at the root Space.

export const CREATOR_CALL_SPACE_SLUG = 'frequency'
/** The root Space's slug. Never a booking page a guest should see. */
export const ROOT_SPACE_SLUG = CREATOR_CALL_SPACE_SLUG
/** The branded Frequency Space that hosts the walkthrough service (same value as HOUSE_SPACE_SLUG). */
export const CREATOR_CALL_BOOKING_SLUG = 'hq'
export const CREATOR_CALL_SERVICE_ID = 'e04a1d31-8a90-4d71-a68e-7deaf7f313af'
/** The call's path on the site, for a caller that builds its own origin (the operator emails). THE WALKTHROUGH PAGE
 *  (owner 2026-12-02): Daniel's own booking page on the site chrome, not a Space's Book tab, which read as an empty
 *  member profile. Same service and engine underneath; the old Space Book links redirect here. */
export const CREATOR_CALL_PATH = '/walkthrough'
export const CREATOR_CALL_URL = `${APP_URL}${CREATOR_CALL_PATH}`
export const CREATOR_CALL_LABEL = 'Book a free 15-minute walkthrough'

/** Where a /spaces/<root>/book link goes instead (LIVE-3015): the same booking page on the branded Space,
 *  every query value (service, at, utm_*) carried over. Pure, so the guard test can pin it. */
export function rootBookingRedirect(query: Record<string, string | string[] | undefined>, bookingSlug: string = CREATOR_CALL_BOOKING_SLUG): string {
  const out = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined) continue
    for (const v of Array.isArray(value) ? value : [value]) out.append(key, v)
  }
  const qs = out.toString()
  return `/spaces/${bookingSlug}/book${qs ? `?${qs}` : ''}`
}

// LONGER WALKTHROUGHS (BOOK-033, owner 2026-12-10): "Keep it advertised as 15 minute, but have a little toggle
// selector for other times." /walkthrough stays the 15-minute overview by default; a small toggle opens a 30-minute
// walkthrough or a 90-minute onboarding. Each length is its own service on the hq Space (the booking engine slices
// open times by a service's duration), with the same host, video link and Zoom provider as the 15-minute one. All
// three are the walkthrough for every follow-on rule (confirm at booking, Deal, drip stop, follow-ups, no-show note):
// callers compare `walkthroughServiceId(id)` against CREATOR_CALL_SERVICE_ID.
type WalkthroughLength = 15 | 30 | 90

export interface WalkthroughOption {
  minutes: WalkthroughLength
  serviceId: string
  /** The toggle's words (owner's own names). */
  label: string
  /** The page heading for this length. Non-breaking hyphen keeps "15-minute" on one line. */
  title: string
  lede: string
  /** What we'll cover, three short lines. */
  cover: readonly string[]
}

export const WALKTHROUGH_OPTIONS: readonly WalkthroughOption[] = [
  {
    minutes: 15,
    serviceId: CREATOR_CALL_SERVICE_ID,
    label: '15 Minute Overview',
    title: 'Book a 15‑minute Frequency overview.',
    lede: "A quick video tour of Frequency. We'll set up your page with you and answer anything you're wondering about.",
    cover: ['A quick look around Frequency', 'Your page, started together', 'Your questions, answered'],
  },
  {
    minutes: 30,
    serviceId: '867475c5-f8c8-4e2a-8a33-20f538da7cac',
    label: '30 Minute Walkthrough',
    title: 'Book a 30‑minute Frequency walkthrough.',
    lede: "A proper walk through Frequency, shaped around what you run. We'll set up your page together and sketch out your first few steps.",
    cover: ['A tour shaped around your work', 'Your page, set up together', 'Your first steps, mapped out'],
  },
  {
    minutes: 90,
    serviceId: 'b6510bb3-8b56-4082-beac-7c1c4916cb85',
    label: '90 Minute Onboarding',
    title: 'Book a 90‑minute Frequency onboarding.',
    lede: "A working session to get you set up. We'll build your Space alongside you, from your page to booking and your first event.",
    cover: ['Your Space, built together', 'Your page, booking and first event', 'A simple plan for your first few weeks'],
  },
]

/** Every walkthrough service id, 15 minutes first. */
export const WALKTHROUGH_SERVICE_IDS: readonly string[] = WALKTHROUGH_OPTIONS.map((o) => o.serviceId)

/** CREATOR_CALL_SERVICE_ID for any walkthrough length, the id itself otherwise. Pure. */
export function walkthroughServiceId(id: unknown): string | null {
  if (typeof id !== 'string' || !id) return null
  return WALKTHROUGH_SERVICE_IDS.includes(id) ? CREATOR_CALL_SERVICE_ID : id
}

/** The option a `?length=` value names; anything else is the advertised 15 minutes. Pure. */
export function walkthroughOption(raw: string | string[] | undefined | null): WalkthroughOption {
  const value = Array.isArray(raw) ? raw[0] : raw
  return WALKTHROUGH_OPTIONS.find((o) => String(o.minutes) === value) ?? WALKTHROUGH_OPTIONS[0]
}

/** The option a service id belongs to, or null when it is not a walkthrough. Pure. */
export function walkthroughOptionForService(id: string | null | undefined): WalkthroughOption | null {
  return WALKTHROUGH_OPTIONS.find((o) => o.serviceId === id) ?? null
}
