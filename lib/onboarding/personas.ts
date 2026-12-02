// Personas — WHO is arriving, self-identified (ADR-125, docs/LEAD-FLOWS.md).
//
// The spine of the intake rework. A persona is the one answer we ask for up front
// ("who are you?") and then carry everywhere: it routes the lead-flow marketing
// track (lib/onboarding/lead-flows.ts), branches the induction's value reel, and
// is stamped on the member (meta.persona + a registered tag) so the site and Vera
// can tailor the experience forever, whatever the sign-up flow becomes.
//
// Client-safe (no server imports). The marketing tag for each persona MUST be
// registered in lib/traits/registry.ts (assignTag throws on unknown keys).

import type { LucideIcon } from 'lucide-react'
import { User, Wrench, Store, Handshake, Lightbulb } from 'lucide-react'
import { REEL, type ReelSlide } from '@/lib/onboarding/funnel-script'
import { LAB_HREF } from '@/lib/marketing/merged-routes'

export type PersonaId = 'visitor' | 'practitioner' | 'partner' | 'builder' | 'investor'

/** Display order in the picker — Visitor first (the default), then the offerings.
 *  Lab champion (investor) is retired from the picker (its definition stays for any
 *  historical deep link / tagged member); it is not surfaced as a choice. */
export const PERSONA_ORDER: PersonaId[] = ['visitor', 'practitioner', 'partner', 'builder']

export const DEFAULT_PERSONA: PersonaId = 'visitor'

/** The marketing track a persona is routed to — what we *show* them and where
 *  "Learn more" points (an existing pillar page for now; dedicated track pages
 *  are future work, see ADR-125). */
interface PersonaTrack {
  /** One-line promise on the lead-flow card + the induction payoff. */
  headline: string
  /** The three things we show this persona (their marketing track, in plain words). */
  shows: [string, string, string]
  learnMoreHref: string
  learnMoreLabel: string
}

export interface Persona {
  id: PersonaId
  /** Noun for admin/analytics + the picker card ("Practitioner"). */
  label: string
  /** First-person identity line in the picker ("I have something to offer"). */
  pitch: string
  /** Lucide icon shown on the picker card (replaces the old emoji; site icons only). */
  Icon: LucideIcon
  emoji: string
  /** Stamped on the member at induction — register it in lib/traits/registry.ts. */
  marketingTag: string
  /** The value reel shown in the induction tour for this persona (reuses the three
   *  product renders with persona-true captions). */
  reel: ReelSlide[]
  /** The marketing track this persona is routed to. */
  track: PersonaTrack
}

// ── Visitor / regular member (the default fall-through) ──────────────────────
const VISITOR: Persona = {
  id: 'visitor',
  label: 'Just here to belong',
  pitch: 'I want to find my people',
  Icon: User,
  emoji: '🧍',
  marketingTag: 'persona_visitor',
  // The visitor sees the original product reel (feed · circles · events) verbatim.
  reel: REEL,
  track: {
    headline: 'Find your people.',
    shows: [
      'A local circle built around what you love',
      'Real gatherings, in person, not another feed',
      'A say in what the community becomes',
    ],
    learnMoreHref: '/the-community',
    learnMoreLabel: 'See the community',
  },
}

// ── Practitioner — has something to offer (hosts, sells what they do) ─────────
// LIVE-709 (ADR-1675): the first beat and the first track line promised "programs" a practitioner
// could spin up in minutes. A Program is a Business Space's Channel with a Chapter blueprint
// (docs/NAMING.md) and nothing sells one, so the promise now names the money paths that are live:
// tickets, paid bookings and Journeys (lib/billing/payout-prompt.ts), sold from Business (ADR-1709).
// The third reel beat promised a global marketplace reaching seekers far past your zip code,
// until 2026-09-09. It was off-model (the nouns are Space, Circle, Event, Practice) and it was
// also untrue: the marketplace is becoming one LOCAL umbrella, not a worldwide listing service.
// It now promises the thing that is actually on offer, which is your own Space in your own town. LIVE-2904:
// no "free Space" or "host free" here; donations and tips come with Crew, and a free Space is not a plan.
const PRACTITIONER: Persona = {
  id: 'practitioner',
  label: 'Practitioner',
  pitch: 'I have something to offer',
  Icon: Wrench,
  emoji: '🛠️',
  marketingTag: 'persona_practitioner',
  reel: [
    { kind: 'render', render: 'feed', title: 'Get paid for your craft', line: 'Open your Space, and donations and tips come with Crew. When you start charging, Business sells tickets, paid bookings, and the Journeys you teach.' },
    { kind: 'render', render: 'circles', title: 'Build a following', line: 'Turn one-off attendees into a circle that comes back: your people, your craft, your cadence.' },
    { kind: 'render', render: 'events', title: 'Put it on the calendar', line: 'Open a Space, list your Events and offerings, and let the people already looking in your town find you.' },
  ],
  track: {
    headline: 'Turn your craft into a community.',
    shows: [
      'Sell tickets, bookings and Journeys',
      'Grow a following that comes back',
      'Open your own Space',
    ],
    learnMoreHref: '/for/coaches-and-healers',
    learnMoreLabel: 'See how a Space works',
  },
}

// ── Partner business — a local spot (hosting + discovery) ─────────────────────
// The reel used to promise a rewards program for regulars and gamified foot traffic. Neither is built,
// so the promise is cut until they ship (ADR-1715, LIVE-793). It names what is live instead:
// hosting in your own space and being found on the map.
const PARTNER: Persona = {
  id: 'partner',
  label: 'Partner business',
  pitch: 'I run a local spot',
  Icon: Store,
  emoji: '🏪',
  marketingTag: 'persona_partner',
  reel: [
    { kind: 'render', render: 'feed', title: 'Bring the community in', line: 'Host a gathering, a workshop or a regular meetup in your space, and the people nearby can find it.' },
    { kind: 'render', render: 'circles', title: 'Open your Space', line: 'Put your place, your Events and your offerings on one page. Donations and tips come with Crew.' },
    { kind: 'render', render: 'events', title: 'Show up on the map', line: 'Get discovered by everyone nearby looking for somewhere real to go tonight.' },
  ],
  track: {
    headline: 'Make your place the place.',
    shows: [
      'Host gatherings people nearby can find',
      'Your own Space for your place',
      'Discovery by everyone gathering nearby',
    ],
    // Was /the-lab (merged into /vision, 2026-10-14). A local spot learns how a Space works; the Lab
    // stays out of the wings (messaging.md: Labs are for the Vision page only).
    learnMoreHref: '/spaces',
    learnMoreLabel: 'See how a Space works',
  },
}

// ── Host or organizer — wants to help build + grow it ─────────────────────────
// Labelled "Community builder" until 2026-10-06; that collided with the Builders family (the
// people who run a Space, CONTENT-VOICE §2f), so the label says what the person does. The id,
// tag and segments stay `builder` so nothing downstream breaks (ADR-1715).
const BUILDER: Persona = {
  id: 'builder',
  label: 'Host or organizer',
  pitch: 'I want to help build it',
  Icon: Handshake,
  emoji: '🤝',
  marketingTag: 'persona_builder',
  reel: [
    { kind: 'render', render: 'feed', title: 'Help it grow', line: 'Welcome newcomers, seed the first circles, and keep the pulse alive where you are.' },
    { kind: 'render', render: 'circles', title: 'Lead a circle', line: 'Start the room you wish existed and gather the people around it.' },
    { kind: 'render', render: 'events', title: 'Make things happen', line: 'Host the gatherings that turn a feed into a real-world community.' },
  ],
  track: {
    headline: 'Build the community you wish existed.',
    shows: [
      'Lead a circle and gather your people',
      'Welcome newcomers as crew',
      'Earn your way to guide of your area',
    ],
    learnMoreHref: '/the-community',
    learnMoreLabel: 'See the community',
  },
}

// ── Investor / Lab champion — wants a Frequency Lab in their town ─────────────
const INVESTOR: Persona = {
  id: 'investor',
  label: 'Lab champion',
  pitch: 'I want a Frequency Lab in my town',
  Icon: Lightbulb,
  emoji: '💡',
  marketingTag: 'persona_investor',
  reel: [
    { kind: 'render', render: 'events', title: 'A Lab in your town', line: 'Bring Frequency’s home base, The Lab, to your city, and anchor a real community around it.' },
    { kind: 'render', render: 'circles', title: 'Ground-floor partner', line: 'Shape where this goes with a real voice, early access, and your name on the foundation.' },
    { kind: 'render', render: 'feed', title: 'Build it with us', line: 'Back the places and gatherings that make local community real again.' },
  ],
  track: {
    headline: 'Bring Frequency to your town.',
    shows: [
      'A Frequency Lab anchored in your city',
      'A real voice in where this goes',
      'Ground-floor partner, your name on the foundation',
    ],
    learnMoreHref: LAB_HREF,
    learnMoreLabel: 'See the vision',
  },
}

export const PERSONAS: Record<PersonaId, Persona> = {
  visitor: VISITOR,
  practitioner: PRACTITIONER,
  partner: PARTNER,
  builder: BUILDER,
  investor: INVESTOR,
}

/** The six operator doors (/for/<slug>) as the "who are you" cards on the Frequency /join. Each door maps to an
 *  existing persona, so the tag, the tour reel and Vera stay as they were; only the cards a visitor sees change.
 *  Order and labels match the doors on /for. */
export const DOOR_CHOICES: readonly { slug: string; label: string; pitch: string; persona: PersonaId }[] = [
  { slug: 'coaches-and-healers', label: 'Coaches and guides', pitch: 'I guide people one on one or in small groups', persona: 'practitioner' },
  { slug: 'studios', label: 'Studios and instructors', pitch: 'I teach classes and run a studio', persona: 'practitioner' },
  { slug: 'event-hosts', label: 'Event hosts', pitch: 'I put on gatherings and events', persona: 'builder' },
  { slug: 'venues', label: 'Venues', pitch: 'I have a space that other groups use', persona: 'partner' },
  { slug: 'nonprofits', label: 'Nonprofits', pitch: 'I run a nonprofit or a cause', persona: 'builder' },
  { slug: 'networks', label: 'Networks', pitch: 'I run chapters in more than one place', persona: 'builder' },
]

/** True for any of the five known persona ids. */
export function isPersonaId(value: string | null | undefined): value is PersonaId {
  return !!value && value in PERSONAS
}

/** Resolve a persona by id, falling back to the default (visitor). */
export function getPersona(id: string | null | undefined): Persona {
  return isPersonaId(id) ? PERSONAS[id] : PERSONAS[DEFAULT_PERSONA]
}

/** Personas in picker order. */
export function listPersonas(): Persona[] {
  return PERSONA_ORDER.map((id) => PERSONAS[id])
}

/** The registered marketing tag for a persona id (or null if unknown). */
export function personaTag(id: string | null | undefined): string | null {
  return isPersonaId(id) ? PERSONAS[id].marketingTag : null
}
