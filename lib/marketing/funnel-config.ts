// OPERATOR FUNNEL DOORS — the config schema (ADR-591). One chrome-free conversion template renders a
// fixed section skeleton and pulls ALL copy from a per-niche config; only copy + which features are
// surfaced change. This is the "one template, five configs" contract (docs/OPERATOR-FUNNELS.md).
//
// Naming note: the internal concept is a "funnel door", NOT "splash" — "splash" is already the QR /
// micro-site scan-time interstitial (lib/qr/splash.ts, the Loom splash lane). The public route is the
// evolved persona door /for/<niche> (short slugs, ADR-591), so these funnels ARE the /for pages.
//
// Voice + naming are locked (docs/CONTENT-VOICE §10, docs/NAMING): plain sentences, the skeptic test,
// NO em dashes, never "AI Engine" (the add-on is listed as Vera AI, 2026-07 overhaul; the Resonance Engine is the machinery, ADR-590), marketing email is
// "Email + Automations" (never "Dispatch", a reserved broadcast term), the Space site is "Profile and
// brand" / "your page", the CRM tool is "Contacts", the scheduler is "Bookings", the code tool is
// "QR Studio". Crew RUNS THE SPACE: every leadership tool, a contact list, donations and tips, on launch-sized
// limits, at a price the owner picks. Selling starts at Business (owner 2026-12-02, the three plans, LIVE-2903).
//
// 🔴 THE ARGUMENT FOR PAYING IS MONEY, NOT MORE (LIVE-255). Every door says the same sentence in its
// own words: PEOPLE JOIN FREE, CREW RUNS YOUR SPACE, BUSINESS IS WHEN YOU START CHARGING. The one thing
// that genuinely needs a plan is named plainly, because naming it is what makes the promise checkable:
// taking payments (paid tickets, memberships, donations, shop checkout, booking deposits) opens at
// Business, and tips come with Crew (ADR-1709, ADR-1978). Do not reintroduce a "paid does more / lifts
// the caps / unlocks" beat here, and that includes a SECTION TITLE (LIVE-255). Do not reintroduce the
// retired ADR-914 framing either (LIVE-911): six spark cards titled a plan as the reason for the
// repeat, selling email, reminders and nudges as plan features, and Crew runs them
// (PLAN_STORY.paid). The spark cards now name
// the repeat they serve with no plan attached, and every line that SELLS says Business beside it.
// Every 0% or "nothing taken" promise carries "plus card processing": Frequency takes no finder’s fee
// on your own people, and the card processor still takes its own. Everything else is a meter, and
// the caps are never typed here, they live in lib/pricing/feature-meters.ts (ADR-837) and the copy
// stays qualitative.

import { FOUNDING_PLACE, OPENING_DATE_LABEL, OPERATOR_CTA_LABEL } from '@/lib/site'
import type { ArchetypeId } from '@/lib/audience/archetypes'
import { NICHE_FUNNEL_DESTINATIONS, type FunnelDestination } from '@/lib/funnels/definitions'
import { priceStringsFrom, defaultPricingInput } from '@/lib/pricing/pricing-page'
import type { PricingGridInput } from '@/lib/pricing/pricing-grid'
import { formatBps, formatCents } from '@/lib/pricing/display'
import { PLAN_STORY } from '@/lib/pricing/plan-story'
import { BETA_ENDS_FULL_LABEL, openSpaceLine } from '@/lib/core/launch-dates'
import { FOUNDING_YEAR, FOUNDING_YEAR_REFUND_LINE } from '@/lib/billing/founding-year'
import { networkTakeRateBpsForPlan, networkTakeRateFromStored } from '@/lib/billing/pricing-keys'

// ── The small, consistent feature-icon set (drawn once, house tokens) ─────────────────────────────
export type FunnelIconName = 'calendar' | 'contact' | 'qr' | 'envelope' | 'spark'

// ── Section shapes ─────────────────────────────────────────────────────────────────────────────────

export interface FunnelHero {
  eyebrow: string
  h1: string
  /** Keyword-rich <title> (the h1 is a benefit line and carries no niche keyword). Falls back to h1
   *  when absent. Keep it ~55 chars including the "· Frequency" title template. */
  seoTitle?: string
  subhead: string
  /** Under the CTA row. Omitted on every door today: the renderer reads doorMicrocopy(), so the shared
   *  "Free to join" line and its beta date are worked out when the page renders, not when this module loads. */
  microcopy?: string
  /** The quiet trust line; a real stat can swap in later. */
  trustLine: string
}

/** A numbered how-it-works step (title + one plain line). */
export interface FunnelStep {
  title: string
  body: string
}

/** An outcome-headline feature row. `soft` marks the lighter "grows with you" row rendered last. */
export interface FunnelFeature {
  title: string
  body: string
  icon: FunnelIconName
  soft?: boolean
}

/** One row of the 3-row funnel pricing beat. The dollar amounts render from the pricing catalog
 *  (lib/pricing/pricing-page.ts) so they never drift; the config carries only the row's identity + the
 *  take-rate / value wording. `kind` selects which catalog figure the component reads. */
export interface FunnelPriceRow {
  kind: 'crew' | 'business' | 'nonprofit' | 'network' | 'resonance'
  /** The plan name shown, e.g. "Crew", "Business", "+ Vera AI" (the add-on's public name; `kind`
   *  stays `resonance`, the machinery's id, ADR-590). */
  name: string
  /** The right-hand descriptor, e.g. "Every leadership tool on your own Space, with donations and tips at no platform fee", "AI that works
   *  for you". Rates come from the shared RATE map, never typed here. */
  detail: string
  /** Featured row (the one the niche is steered toward). */
  featured?: boolean
}

interface FunnelFaq {
  q: string
  a: string
}

/** A full niche funnel config. Hero / Problem / HowItWorks / Features / Pricing rows / FAQ / FinalCTA are
 *  per-niche; the Loop copy, Mission, AssuranceBar base, and Footer are SHARED constants below (a config
 *  may override the assurance bar for the nonprofit swap). */
export interface FunnelConfig {
  /** The /for/<slug> route (short slug, ADR-591). A SEARCH keyword, so it can be long. */
  slug: string
  /** The funnel SEQUENCE slug this door starts (ADR-1238): the key of NICHE_FUNNEL_DESTINATIONS, whose row the
   *  Start free button links to directly, `/spaces/new?mode=<type>:<variant>`, so the operator lands in
   *  Create-a-Space pre-seeded in the niche's Mode (SCAN-1378: the button no longer builds a /join sequence link). This is the ONE bridge between the door vocabulary
   *  (`coaches-and-healers`) and the funnel vocabulary (`coaches`); the Mode itself is declared once, on
   *  the destination row, never here. */
  niche: string
  /** The Builder or Latent Leader archetypes this door is written for (ADR-1715, CONTENT-VOICE §2).
   *  Internal: it steers copy and reporting, and never renders on the page. */
  archetypes: readonly ArchetypeId[]
  hero: FunnelHero
  /** Answer-first meta description (~150 chars). The hero subhead is written for the page and runs long
   *  (184 chars truncates in SERPs), so set this for the crawlable summary. Falls back to subhead. */
  metaDescription?: string
  problem: { header: string; body: string; caption: string }
  howItWorks: { header: string; steps: FunnelStep[]; caption: string }
  features: FunnelFeature[]
  /** The 3-row pricing beat + the break-even caption + the fee note. */
  pricing: { header: string; intro: string; rows: FunnelPriceRow[]; breakEvenCaption: string; note: string }
  faq: FunnelFaq[]
  finalCta: { header: string; subhead: string; microcopy?: string }
  /** The Loop section copy: a setup line ABOVE the diagram (intro) + a plain payoff line BELOW it, so a
   *  cold visitor understands exactly how a practice grows here. Falls back to the shared LOOP_COPY. */
  loop?: { header?: string; intro?: string; payoff?: string }
  /** Override the shared 4-item assurance bar (the nonprofit route swaps the last item). */
  assuranceBar?: readonly string[]
  /** Give the Loop diagram extra prominence (rendered again after HowItWorks). Community builders. */
  loopProminent?: boolean
  /** The verified-501c3 route: pricing shows Crew / Business at Non Profit pricing / +Vera AI and "on what you raise". */
  nonprofit?: boolean
}

// ── SHARED constants (identical on every funnel; do not re-author per niche) ───────────────────────

/** The one primary CTA label everywhere (Hero, Pricing, FinalCTA). */
// DERIVED, not declared (ADR-1197). This was a third independent CTA constant sitting beside
// BETA_CTA_LABEL and the home page's own override — the five-labels-for-one-entrance problem, one
// third of it. The operator doors and the operator marketing pages now say the same word because
// they read the same constant.
export const FUNNEL_CTA_LABEL: string = OPERATOR_CTA_LABEL
/** The one ghost secondary, Hero only, scrolls to How it works. */
export const FUNNEL_SECONDARY_LABEL = "See what's inside"

/** The base assurance bar (four items). The nonprofit route overrides the last item. */
const ASSURANCE_BASE = [
  'Start with your page',
  'No contracts',
  'Your contacts export any time',
  'One honest price',
] as const

const ASSURANCE_NONPROFIT = [
  'Start with your page',
  'No contracts',
  'Your contacts export any time',
  'Flat price, never per seat',
] as const

/** The signature loop copy (same on every funnel). The graphic is the Contacts + QR referral loop. */
export const LOOP_COPY = {
  header: 'Meet, remember, invite.',
  caption: 'Share a date. Welcome people. Keep in touch.',
} as const

/** The founder's-why mission block, identical on all five. */
export const MISSION_COPY = {
  header: 'Built by someone who needed it.',
  body: "Frequency started in a healing practice, from the same pile of tabs and lost follow-ups. It's a place for community builders to share a class, welcome people at a gathering and keep in touch afterward. Start with the people you meet and the work you want to do together.",
} as const

/** The minimal splash footer (logo + tagline + a minimal legal row; no other exits). */
export const FUNNEL_FOOTER = {
  tagline: 'Get people together. Do things on purpose.',
  links: [
    // A door has to lead somewhere other than out. Before this the footer carried only legal
    // boilerplate and the header carried only the logo, so an operator who wanted the numbers
    // before deciding had no route to them from the page selling them (ADR-1197, LIVE-147).
    { label: 'Pricing', href: '/pricing' },
    { label: 'Privacy', href: '/privacy' },
    { label: 'Terms', href: '/terms' },
    { label: 'Contact', href: 'mailto:hello@frequencylocal.com' },
  ],
} as const

// ── THE CONFIGS ARE BUILT FROM THE PRICING INPUT (SCAN-793) ───────────────────────────────────────
// This module used to compute P and RATE at load from the code defaults, so an /admin/pricing edit
// moved /pricing and llms.txt and left every /for door quoting the old fee. The route resolves the
// operator's config (loadPricingInput) and hands it to getFunnelConfig; the words are unchanged, only
// the figures they interpolate now come from the input. The body is not re-indented on purpose, so the
// copy diff stays readable.
function buildFunnelConfigs(input: PricingGridInput): Record<string, FunnelConfig> {
// Every dollar figure in the funnel copy interpolates from the resolved catalog in the input, so no FAQ
// answer here can quote a price the catalog does not carry.
const P = priceStringsFrom(input.catalog)

// Every RATE interpolates from the take-rate vector in the input (the operator's config over the code
// defaults, resolved by the route). Only a plan that sells has a fee (ADR-1709), and it is ONE finder's fee
// with a cap (ADR-1978): the rate and the cap are both read here, never typed.
const rates = networkTakeRateFromStored(input.values.take_rate)
const RATE = {
  business: formatBps(networkTakeRateBpsForPlan('business', rates)),
  cap: formatCents(rates.capCents),
}
/** The Crew row's honest descriptor (owner 2026-12-02, LIVE-2903): Crew runs your own Space with every
 *  leadership tool, and takes donations and tips. It sells nothing; that is Business. */
const CREW_ROW_DETAIL = 'Every leadership tool on your own Space, with donations and tips at no platform fee, plus card processing'
/** The business row's descriptor: selling opens here, with the introduction fee beside it. */
const NETWORK_ROW_DETAIL = 'One home for every chapter, each with its own page, calendar and leaders'
const BUSINESS_ROW_DETAIL = `Selling starts here, ${RATE.business} once per introduced customer, never more than ${RATE.cap}`
/** The break-even proof, stated once: the fee only ever applies to a NEW person the network brought. */
function breakEvenCaption(keep: string): string {
  return `No fee on ${keep}, ever, only card processing. One finder’s fee, ${RATE.business} and never more than ${RATE.cap}, applies once, to the first purchase from a customer the network introduces. Your plan subscription and card processing are separate.`
}

/** The shared pricing-beat intro. It leads with the three plans (owner 2026-12-02, LIVE-2903): joining is
 *  free, Crew runs your Space at a price you pick, and Business is what a Space takes when it starts
 *  charging (ADR-1709). The per-niche clause names the moment a door's reader would actually step up. */
function pricingIntro(stepUp: string): string {
  return `${PLAN_STORY.lines} Crew comes with every leadership tool on your own Space, and takes donations and tips with no platform fee, plus card processing. ${stepUp} The finder’s fee on a customer the network introduces is separate from your plan, charged once and capped.`
}

/** The one lead offer through the close (owner cards 2026-12-11, LIVE-3603): every door's cost answer names the
 *  Founding Year the way /pricing does, read off FOUNDING_YEAR, never typed. Dated so it reads true after the close. */
const FOUNDING_YEAR_LEAD = `Until ${BETA_ENDS_FULL_LABEL}, the Founding Year is ${formatCents(FOUNDING_YEAR.priceCents.business)} for a year of Business that starts ${FOUNDING_YEAR.yearStartsLabel}, with a setup call. ${FOUNDING_YEAR_REFUND_LINE}.`

/** The shared what-does-it-cost FAQ answer, with the per-niche "no finder’s fee on ..." clause and an
 *  optional extra sentence (the community-builders Collective line). One template, five doors. */
function costAnswer(keep: string, extra = ''): string {
  return `${PLAN_STORY.crewSpace} You pay for Business when you start charging: Business is ${P.businessList} a month, and it opens paid tickets, memberships, bookings and your shop. ${FOUNDING_YEAR_LEAD} Frequency takes one finder’s fee, ${RATE.business} and never more than ${RATE.cap}, on the first purchase from a customer the network introduces, and 0% on the people already yours. There's no fee on ${keep}, only card processing.${extra} Crew runs your page, contacts, email, bookings and events, and takes donations and tips with no platform fee, plus card processing. You always see the full number, nothing hidden.`
}


// ── Config #1: Coaches & Healers (the reference build) ─────────────────────────────────────────────

const COACHES_FUNNEL: FunnelConfig = {
  // Canonical persona slug (ADR-590): the /for door, the pricing "by who you are" strip, and the persona
  // registry all speak ONE slug vocabulary now, so the strip card lands here instead of 404ing.
  slug: 'coaches-and-healers',
  niche: 'coaches',
  archetypes: ['second_act'],
  hero: {
    eyebrow: 'For coaches and guides',
    h1: "You're good with people. Keep the paperwork out of the way.",
    seoTitle: "Bookings and community for coaches and guides",
    subhead:
      "Bookings in one app, Venmo in another, client notes on your phone? For healers, coaches and bodyworkers in North County: one page where clients book, pay and hear from you.",
    trustLine: '0% on your own audience, plus card processing.',
  },
  metaDescription:
    "Build community through sessions. Share dates and keep in touch with clients on Frequency. For coaches and guides. Start with your Space.",
  problem: {
    header: "You want to spend time with clients. There are bookings and follow-ups to handle too.",
    body: "Bookings in one tab, client notes in another, and follow-ups to write between sessions. Keep the details with your practice so you can find them before the next appointment.",
    caption: "Start with the next gathering.",
  },
  howItWorks: {
    header: "Put your next session on the calendar.",
    steps: [
      { title: "Describe your practice.", body: "Add your name, the sessions you offer and how clients can reach you." },
      { title: "Bring your contacts.", body: "Import client details or share your Frequency card after a conversation." },
      { title: "Open your calendar.", body: "Add your available times. Choose Business when you want clients to pay for sessions and packages." },
    ],
    caption: "Start with the next session.",
  },
  features: [
    {
      icon: "calendar",
      title: "Let clients choose a session.",
      body: "Share your available times. Clients can book from your page, and Business adds payment for sessions and packages.",
    },
    {
      icon: "contact",
      title: "Look back before you follow up.",
      body: "Keep client details and notes in Contacts. Import a list or scan a business card when you meet someone.",
    },
    {
      icon: "qr",
      title: "Share your practice after a conversation.",
      body: "Offer your Frequency card so someone can find your page and save your details. Invite them to a session or workshop.",
    },
    {
      icon: "spark",
      soft: true,
      title: "Write to a client you haven’t seen in a while.",
      body: "Choose people from Contacts and send a note about your next session or workshop. Use reminders for upcoming appointments.",
    },
  ],
  loop: {
    header: "Meet, remember, invite.",
    intro: "A conversation can lead to a session. Give the person you meet a way to find your practice.",
    payoff: "Share your card, let a client choose a time, and keep their details handy for your next conversation.",
  },
  pricing: {
    header: 'One honest price.',
    intro: pricingIntro('When your practice starts charging for sessions and packages, that is Business.'),
    rows: [
      { kind: 'crew', name: 'Crew', detail: CREW_ROW_DETAIL },
      { kind: 'business', name: 'Business', detail: BUSINESS_ROW_DETAIL, featured: true },
      { kind: 'resonance', name: '+ Vera AI', detail: 'AI that works for you' },
    ],
    breakEvenCaption: breakEvenCaption('the bookings you bring in yourself'),
    note: "Your plan subscription is separate from card processing and the finder’s fee. The finder’s fee applies once, to the first purchase from a customer the network introduces. Review your plan and transaction fees before you confirm. You can export your contacts.",
  },
  faq: [
    { q: 'Do I need to be technical?', a: "No. Start with your name and a gathering. Add the rest when you’re ready." },
    { q: 'What does it actually cost?', a: costAnswer('your own bookings') },
    { q: 'Where is Frequency available?', a: `Frequency is in open beta in ${FOUNDING_PLACE} now, so you can open your Space today. The official launch is ${OPENING_DATE_LABEL}.` },
    { q: 'Can I take my contacts with me?', a: 'Yes, any time. Download a VCard or export your whole list.' },
    { q: 'Will my clients need to download anything?', a: 'No. They book and pay from a link.' },
    { q: 'What if I also run classes or events?', a: "It grows with you. The same Space handles memberships, tickets, and check-in when you're ready." },
    { q: 'Is my client information private?', a: 'Yes. Your contacts are yours, held securely, never sold.' },
  ],
  finalCta: {
    header: "Put your next session on the calendar.",
    subhead: "Share your practice, add your available times and let clients book from your page.",
  },
}

// ── Config #2: Studios (business:membership) ───────────────────────────────────────────────────────

const STUDIOS_FUNNEL: FunnelConfig = {
  slug: 'studios',
  niche: 'studios',
  archetypes: ['studio_keeper'],
  hero: {
    eyebrow: 'For studios and instructors',
    h1: "You teach the class. Keep the bookings close.",
    seoTitle: "Classes and community for studios",
    subhead:
      "Schedule on Instagram, payments at the desk, members in a group text? For yoga, dance and movement studios in North County: one schedule people book from.",
    trustLine: '0% on your own audience, plus card processing.',
  },
  metaDescription:
    "Build community through classes. Share dates and keep in touch with members on Frequency. For studios and instructors. Start with your Space.",
  problem: {
    header: "Teaching the class is one part of the day. Keeping up with bookings and member messages is another.",
    body: "Your schedule changes, someone needs a class pack, and you want to welcome a new member. Keep the class details and check-ins with your studio.",
    caption: "Start with the next gathering.",
  },
  howItWorks: {
    header: "Start with your studio and schedule.",
    steps: [
      { title: "Add your studio.", body: "Share your location, classes and schedule on your Space page." },
      { title: "Invite your members.", body: "Import your roster or share your page so members can find the class details." },
      { title: "Open your schedule.", body: "Take class bookings and check people in. Business adds paid memberships and class packs." },
    ],
    caption: "Start with the next class.",
  },
  features: [
    {
      icon: "calendar",
      title: "Let members book their class.",
      body: "Post your class schedule. On Business, offer memberships and class packs with recurring billing.",
    },
    {
      icon: "contact",
      title: "See who has been to class.",
      body: "Look at check-ins and member history before you write to someone. Find first visits and people you haven’t seen recently.",
    },
    {
      icon: "qr",
      title: "Greet people as they arrive.",
      body: "Put your QR code by the door and invite members to check in. Look for new names so you can welcome them.",
    },
    {
      icon: "spark",
      soft: true,
      title: "Send the next class invitation.",
      body: "Write to your members about a schedule change or a class you are running. Set reminders for upcoming gatherings.",
    },
  ],
  loop: {
    header: "Meet, remember, invite.",
    intro: "A class has a date, a place and people to welcome. Keep those details together.",
    payoff: "Share the schedule, take the booking, and check members in when they arrive. Use their names when you send the next class update.",
  },
  pricing: {
    header: 'One honest price.',
    intro: pricingIntro('When your studio starts selling classes and memberships, that is Business.'),
    rows: [
      { kind: 'crew', name: 'Crew', detail: CREW_ROW_DETAIL },
      { kind: 'business', name: 'Business', detail: BUSINESS_ROW_DETAIL, featured: true },
      { kind: 'resonance', name: '+ Vera AI', detail: 'AI that works for you' },
    ],
    breakEvenCaption: breakEvenCaption('the memberships you sell yourself'),
    note: 'Your plan subscription is separate from card processing and the finder’s fee. The finder’s fee applies once, to the first purchase from a customer the network introduces. Review your plan and transaction fees before you confirm. You can export your contacts.',
  },
  faq: [
    { q: 'Do I need to be technical?', a: "No. Start with your name and a gathering. Add the rest when you’re ready." },
    { q: 'What does it actually cost?', a: costAnswer('the memberships you sell') },
    { q: 'Where is Frequency available?', a: `Frequency is in open beta in ${FOUNDING_PLACE} now, so you can open your Space today. The official launch is ${OPENING_DATE_LABEL}.` },
    { q: 'Can I take my members with me?', a: 'Yes, any time. Export your whole member list whenever you want.' },
    { q: 'Will my members need to download anything?', a: 'No. They book and pay from a link, and check in with a QR code.' },
    { q: 'What if I also run workshops or events?', a: 'It grows with you. The same Space handles tickets, one-off workshops, and check-in when you’re ready.' },
    { q: 'Is my member information private?', a: 'Yes. Your contacts are yours, held securely, never sold.' },
  ],
  finalCta: {
    header: "Make a place for your studio community.",
    subhead: "Share your schedule, welcome members and keep a way to tell them about the next class.",
  },
}

// ── Config #3: Event hosts (business:ticketed) ───────────────────────────────────────────────────────

const EVENTS_FUNNEL: FunnelConfig = {
  slug: 'event-hosts',
  niche: 'hosts',
  archetypes: ['gathering_host'],
  hero: {
    eyebrow: 'For event hosts and organizers',
    h1: "A great gathering deserves a way to remember the people in it.",
    seoTitle: "Tickets and community events for local hosts",
    subhead:
      "Posting everywhere and still guessing who will show? For sound baths, ecstatic dance, workshops and retreats in North County: RSVPs, tickets and check-in on one page.",
    trustLine: '0% on your own audience, plus card processing.',
  },
  metaDescription:
    "Build community through events. Share dates and keep in touch with guests on Frequency. For event hosts. Start with your Space.",
  problem: {
    header: "The night is over. You still need a way to reach the people who came.",
    body: "Tickets are in one place and the guest list is somewhere else. Keep the event details, check-in and contacts together before you announce the next date.",
    caption: "Start with the next gathering.",
  },
  howItWorks: {
    header: "From event details to the door.",
    steps: [
      { title: "Post the date.", body: "Add your event, venue and the details guests need before they come." },
      { title: "Open RSVPs or tickets.", body: "Offer free RSVPs on your Space, or choose Business to sell tickets." },
      { title: "Welcome guests.", body: "Use your QR code and guest list at the door, then keep a way to share the next event." },
    ],
    caption: "Start with the next event.",
  },
  features: [
    {
      icon: "calendar",
      title: "Sell a ticket from your event page.",
      body: "Set your date and capacity. Free RSVPs are available on your Space; Business adds paid tickets.",
    },
    {
      icon: "contact",
      title: "Look back at the guest list.",
      body: "Keep the people who checked in in Contacts. Use the list when you want to invite guests to another event.",
    },
    {
      icon: "qr",
      title: "Check tickets at the door.",
      body: "Invite guests to scan your QR code when they arrive. Use your guest list to check people in and handle walk-ins.",
    },
    {
      icon: "spark",
      soft: true,
      title: "Tell guests about the next date.",
      body: "Send an update to people who have gathered with you before. Include the date and a link to the next event.",
    },
  ],
  loop: {
    header: "Meet, remember, invite.",
    intro: "The next invitation starts with a way to reach past guests.",
    payoff: "Post the event, check guests in, then share your next date with people who came before.",
  },
  pricing: {
    header: 'One honest price.',
    intro: pricingIntro('When your events start selling tickets, that is Business.'),
    rows: [
      { kind: 'crew', name: 'Crew', detail: CREW_ROW_DETAIL },
      { kind: 'business', name: 'Business', detail: BUSINESS_ROW_DETAIL, featured: true },
      { kind: 'resonance', name: '+ Vera AI', detail: 'AI that works for you' },
    ],
    breakEvenCaption: breakEvenCaption('the tickets you sell yourself'),
    note: 'Your plan subscription is separate from card processing and the finder’s fee. The finder’s fee applies once, to the first purchase from a customer the network introduces. Review your plan and transaction fees before you confirm. You can export your contacts.',
  },
  faq: [
    { q: 'Do I need to be technical?', a: "No. Start with your name and a gathering. Add the rest when you’re ready." },
    { q: 'What does it actually cost?', a: costAnswer('the tickets you sell') },
    { q: 'Where is Frequency available?', a: `Frequency is in open beta in ${FOUNDING_PLACE} now, so you can open your Space today. The official launch is ${OPENING_DATE_LABEL}.` },
    { q: 'Can I take my guest list with me?', a: 'Yes, any time. Export your whole list whenever you want.' },
    { q: 'Will my guests need to download anything?', a: 'No. They buy and check in from a link and a QR code.' },
    { q: 'What if I also run memberships or classes?', a: 'It grows with you. The same Space handles memberships and recurring classes when you’re ready.' },
    { q: 'Is my guest information private?', a: 'Yes. Your contacts are yours, held securely, never sold.' },
  ],
  finalCta: {
    header: "Share your next event.",
    subhead: "Add the date, offer free RSVPs, or sell tickets on Business, and tell guests what to expect.",
  },
}

// ── Config #4: Venues (business:ticketed; a room that hosts other people's gatherings, ADR-1863) ─────

const VENUES_FUNNEL: FunnelConfig = {
  slug: 'venues',
  niche: 'venues',
  archetypes: ['studio_keeper'],
  hero: {
    eyebrow: 'For venues and rooms that host',
    h1: "A home for every group that meets in your space.",
    seoTitle: "Community gatherings and calendars for venues",
    subhead:
      "Every group that uses your space books by text? For studios, halls and cafes in North County: put their dates on one calendar and welcome guests at the door.",
    trustLine: '0% on your own audience, plus card processing.',
  },
  metaDescription:
    "Build community through gatherings. Share dates and keep in touch with guests on Frequency. For venues. Start with your Space.",
  problem: {
    header: "Different groups use your venue. Keeping track of their dates and guests takes work.",
    body: "A yoga group meets on Tuesday and a workshop arrives at the weekend. Give each host a place on your calendar and keep the arrival details easy to find.",
    caption: "Start with the next gathering.",
  },
  howItWorks: {
    header: "Give each gathering a place on your calendar.",
    steps: [
      { title: "Add your venue.", body: "Share your location, hours and the kinds of gatherings you host." },
      { title: "Bring the groups in.", body: "List the gatherings at your venue and link to each host." },
      { title: "Welcome people at the door.", body: "Invite guests to check in so you can look back at who came." },
    ],
    caption: "Start with the next gathering.",
  },
  features: [
    {
      icon: "calendar",
      title: "Show which groups meet at your venue.",
      body: "Put gatherings on your venue calendar, with each host linked to their own page. Guests can see the dates in one place.",
    },
    {
      icon: "qr",
      title: "Welcome guests at the door.",
      body: "Invite people to scan your QR code and check in. See who has arrived for the gathering.",
    },
    {
      icon: "contact",
      title: "Keep a way to reach your guests.",
      body: "Look back at the people who checked in at your venue. Send an invitation when you have another date to share.",
    },
    {
      icon: "calendar",
      soft: true,
      title: "Offer paid tickets and passes.",
      body: "On Business, sell tickets and passes for your venue. Guests who are already yours carry no fee, only card processing.",
    },
  ],
  loop: {
    header: "Meet, remember, invite.",
    intro: "Different groups can share a venue without losing their own pages.",
    payoff: "Show each gathering on the venue calendar, welcome its guests and keep a way to invite people to another night.",
  },
  pricing: {
    header: 'One honest price.',
    intro: pricingIntro('When the room starts selling tickets or passes, that is Business.'),
    rows: [
      { kind: 'crew', name: 'Crew', detail: CREW_ROW_DETAIL },
      { kind: 'business', name: 'Business', detail: BUSINESS_ROW_DETAIL, featured: true },
      { kind: 'resonance', name: '+ Vera AI', detail: 'AI that works for you' },
    ],
    breakEvenCaption: breakEvenCaption('the tickets and passes you sell yourself'),
    note: 'Your plan subscription is separate from card processing and the finder’s fee. The finder’s fee applies once, to the first purchase from a customer the network introduces. Review your plan and transaction fees before you confirm. You can export your contacts.',
  },
  faq: [
    { q: 'Do I need to be technical?', a: "No. Start with your name and a gathering. Add the rest when you’re ready." },
    { q: 'What does it actually cost?', a: costAnswer('the tickets and passes you sell') },
    { q: 'Where is Frequency available?', a: `Frequency is in open beta in ${FOUNDING_PLACE} now, so you can open your Space today. The official launch is ${OPENING_DATE_LABEL}.` },
    { q: 'Do the groups that use my room need accounts?', a: 'Hosts do, and it is free. Their guests only need a link.' },
    { q: 'Can I take my list with me?', a: 'Yes, any time. Export your whole list whenever you want.' },
    { q: 'Is my guest information private?', a: 'Yes. Your contacts are yours, held securely, never sold.' },
  ],
  finalCta: {
    header: "Give local groups a place to gather.",
    subhead: "Add your venue, bring the hosts together on your calendar and share the dates with guests.",
  },
}

// ── Config #5: Nonprofits (nonprofit:donations; the assurance bar swaps, and Business shows at Non Profit pricing) ─

const NONPROFITS_FUNNEL: FunnelConfig = {
  slug: 'nonprofits',
  niche: 'nonprofits',
  archetypes: ['network_steward'],
  nonprofit: true,
  hero: {
    eyebrow: 'For Non Profits and 501(c)(3) organizations',
    h1: "The people who believe in your work deserve to be known. We take no cut.",
    seoTitle: "Donations and community programs for Non Profits",
    subhead:
      "Supporters come to the event, then you lose touch until the next ask? For North County Non Profits: your programs, gatherings and donors in one place.",
    trustLine: 'No finder’s fee on what you raise, plus card processing.',
  },
  metaDescription:
    "Build community through programs. Share dates and keep in touch with supporters on Frequency. For Non Profits. Start with your Space.",
  problem: {
    header: "Supporters care about your work. Keeping in touch between campaigns takes time.",
    body: "There are program sign-ups, donor records and updates to send. Keep supporters and their involvement with your organization so you can follow up between campaigns.",
    caption: "Start with the next gathering.",
  },
  howItWorks: {
    header: "Start with your work and your supporters.",
    steps: [
      { title: "Share your organization.", body: "Describe your work and add the programs people can join." },
      { title: "Bring your supporters.", body: "Import your supporter list or share your Frequency card after a conversation." },
      { title: "Open donations.", body: "Take one-time and recurring gifts with Crew. Verify your 501(c)(3) status for Non Profit pricing when you sell." },
    ],
    caption: "Start with the next program.",
  },
  features: [
    {
      icon: "spark",
      title: "Offer one-time and recurring giving.",
      body: "With Crew, take donations and keep donor details with your supporter contacts. There is no platform fee on a donation, only card processing.",
    },
    {
      icon: "calendar",
      title: "Let people enroll in your programs.",
      body: "Share a program on your page and take sign-ups there. Use check-in when your group meets in person.",
    },
    {
      icon: "qr",
      title: "Share your work after a conversation.",
      body: "Offer your Frequency card so someone can find your programs and ways to support them. Keep a way to follow up.",
    },
    {
      icon: "spark",
      soft: true,
      title: "Keep supporters informed between campaigns.",
      body: "Send a note about your work, a program date or the next appeal. Keep receipts and recurring-gift reminders with your donation records.",
    },
  ],
  loop: {
    header: "Meet, remember, invite.",
    intro: "A supporter might give, join a program or share your work. Make each next step clear.",
    payoff: "Share your programs and ways to give, record the support you receive, then send a note about what’s happening next.",
  },
  pricing: {
    header: 'Free to join. Nothing taken on what you raise.',
    intro: `${PLAN_STORY.lines} Donations and tips come with Crew, with no platform fee on what you raise, plus card processing. Selling opens on Business, and verified 501(c)(3) organizations get Non Profit pricing on it, with no finder’s fee.`,
    rows: [
      { kind: 'crew', name: 'Crew', detail: CREW_ROW_DETAIL },
      { kind: 'nonprofit', name: 'Business, Non Profit pricing', detail: 'Selling opens here, for verified 501(c)(3) organizations, with no finder’s fee', featured: true },
      { kind: 'resonance', name: '+ Vera AI', detail: 'AI that works for you' },
    ],
    breakEvenCaption: 'No platform fee on what you raise, only card processing. Verified 501(c)(3) organizations pay no finder’s fee with Non Profit pricing.',
    note: 'We never take a share of your donations. Your supporters export any time, so you are never locked in.',
  },
  faq: [
    { q: 'Do I need to be technical?', a: "No. Start with your name and a gathering. Add the rest when you’re ready." },
    { q: 'What does it actually cost?', a: `${PLAN_STORY.crewSpace} Donations and tips come with Crew. Selling opens on Business, and verified 501(c)(3) organizations get Non Profit pricing on it, ${P.nonprofit} a month flat, never per seat, with no finder’s fee on what you raise. You always see the full number, nothing hidden.` },
    { q: 'Where is Frequency available?', a: `Frequency is in open beta in ${FOUNDING_PLACE} now, so you can open your Space today. The official launch is ${OPENING_DATE_LABEL}.` },
    { q: 'Do you take a cut of donations?', a: 'No. We never take a share of a donation. Card processing is the only fee on a gift, and it goes to the card processor, not to us.' },
    { q: 'Can I take my supporters with me?', a: 'Yes, any time. Export your whole supporter list whenever you want.' },
    { q: 'How do we get Non Profit pricing?', a: 'Verify your 501(c)(3) status in your Space settings. Non Profit pricing then applies when you choose Business.' },
    { q: 'Is my supporter information private?', a: 'Yes. Your contacts are yours, held securely, never sold.' },
  ],
  finalCta: {
    header: "Make a place for the people behind your work.",
    subhead: "Share your programs, keep in touch with supporters and offer donations with Crew.",
  },
}

// ── Config #6: The Network (chapters under one owner, ADR-1863) ──────────────────────────────────────
// A group with chapters in several towns. Each chapter runs its own Space; the Network ties them together.
// The Network plan's number lives on /pricing, never here.

const NETWORKS_FUNNEL: FunnelConfig = {
  slug: 'networks',
  niche: 'networks',
  archetypes: ['network_steward'],
  hero: {
    eyebrow: 'For groups with chapters',
    h1: "Every chapter is its own circle. Keep them connected.",
    seoTitle: "Chapters and shared calendars for networks",
    subhead:
      "Every chapter in its own group chat? For networking groups and clubs across North County: a page for each chapter and one calendar across every town.",
    trustLine: 'Each chapter runs on its own Space.',
  },
  metaDescription:
    "Build community through chapters. Share dates and keep in touch with members on Frequency. For network leaders. Start with your Space.",
  problem: {
    header: "Your chapters meet in different places. It takes work to keep everyone informed.",
    body: "Each chapter has its own leaders and calendar. Bring the dates together while letting chapter leaders manage their own gatherings.",
    caption: "Start with the next gathering.",
  },
  howItWorks: {
    header: "Give each chapter its own place.",
    steps: [
      { title: "Create the network home.", body: "Describe your organization and the chapters it brings together." },
      { title: "Add your chapters.", body: "Give each chapter its own Space, page and calendar." },
      { title: "Invite chapter leaders.", body: "Let leaders run their chapters while central admins see the network together." },
    ],
    caption: "Start with your chapter list.",
  },
  features: [
    {
      icon: 'calendar',
      title: 'A calendar for every chapter, and one for all.',
      body: 'Each chapter runs its own events. The Network page shows them together.',
    },
    {
      icon: 'contact',
      title: 'Members who can move.',
      body: 'Offer a network membership across chapters. Check its listed benefits and access.',
    },
    {
      icon: 'spark',
      title: 'A shared site for every chapter.',
      body: 'Each chapter can have its own website, billed to the Network. Pricing is on the pricing page.',
    },
    {
      icon: 'spark',
      soft: true,
      title: 'One report across the network.',
      body: 'Who came, where, and how it is growing, for every chapter in one view.',
    },
  ],
  loop: {
    header: "Meet, remember, invite.",
    intro: "Chapters can share a network home while keeping their local calendars.",
    payoff: "Add a chapter, invite its leaders and show its dates on the network calendar. Central admins can look across the chapters together.",
  },
  pricing: {
    header: 'Free to join. Add the Network when you’re ready.',
    intro: pricingIntro('When your chapters start charging, each one is Business.'),
    rows: [
      { kind: 'crew', name: 'Crew', detail: CREW_ROW_DETAIL },
      { kind: 'network', name: 'Network', detail: NETWORK_ROW_DETAIL, featured: true },
    ],
    breakEvenCaption: breakEvenCaption('what your chapters sell to their own people'),
    note: 'The Network plan joins your chapters under one home. Its price is on the pricing page, and you always see the full number.',
  },
  faq: [
    { q: 'Do I need all my chapters to start?', a: 'You can plan your chapter list before setting up the Network. Check the Network plan on the pricing page for included chapters and minimums.' },
    { q: 'What does it cost?', a: costAnswer('what your chapters sell') },
    { q: 'Where is Frequency available?', a: `Frequency is in open beta in ${FOUNDING_PLACE} now, so you can open your Space today. The official launch is ${OPENING_DATE_LABEL}.` },
    { q: 'Can a chapter leave with its people?', a: 'Yes. Contacts export any time, so nothing is locked in.' },
    { q: 'Is member information private?', a: 'Yes. Contacts are held securely and never sold.' },
  ],
  finalCta: {
    header: "Keep your chapters connected.",
    subhead: "Give chapter leaders their own Spaces, share the network calendar and see your organization together.",
  },
}

// ── Configs #7 to #13: the seven business profiles (LIVE-1512 follow-up) ──────────────────────────────
// Each profile from lib/theme/mega-theme.ts gets its own door. Same template, same fee facts (the helpers
// above), same Start free bridge; only the copy and the Mode a finished operator lands in change. The
// Mode is declared once, on the NICHE_FUNNEL_DESTINATIONS row, never here.

const GENERAL_FUNNEL: FunnelConfig = {
  slug: 'local-businesses',
  niche: 'general',
  archetypes: ['host_connector'],
  hero: {
    eyebrow: 'For local businesses',
    h1: "You run the business. Keep your people close to it.",
    seoTitle: "A page, bookings and contacts for local businesses",
    subhead:
      "Share your hours and services, take bookings and keep in touch with the customers you meet. Give your regulars a place to find what is on.",
    trustLine: '0% on your own audience, plus card processing.',
  },
  metaDescription:
    "Build a local following. Share dates, take bookings and keep in touch with customers on Frequency. For local businesses. Start with your Space.",
  problem: {
    header: "Customers come in, say hi and leave. Keeping in touch afterward is the part that slips.",
    body: "Your hours are on one site, your bookings on another, and the regulars who would come back never hear from you. Keep your page, your contacts and your dates together so a good visit can turn into the next one.",
    caption: "Start with the next gathering.",
  },
  howItWorks: {
    header: "Put your business on one page.",
    steps: [
      { title: "Describe your business.", body: "Add your name, hours, services and how people can reach you." },
      { title: "Bring your customers.", body: "Import a list or share your Frequency card after a conversation." },
      { title: "Open bookings and dates.", body: "Add available times or a gathering. Choose Business when you want to charge." },
    ],
    caption: "Start with the next date.",
  },
  features: [
    {
      icon: "calendar",
      title: "Let customers book a time.",
      body: "Share your available times. Customers book from your page, and Business adds payment for services and deposits.",
    },
    {
      icon: "contact",
      title: "Remember who came in.",
      body: "Keep customer details and notes in Contacts. Import a list or scan a card when you meet someone new.",
    },
    {
      icon: "qr",
      title: "Share your page at the counter.",
      body: "Offer your Frequency card so a customer can find your page and save your details before they leave.",
    },
    {
      icon: "spark",
      soft: true,
      title: "Write to the regulars you haven’t seen.",
      body: "Choose people from Contacts and send a note about a new service, a date or a quiet week. Reminders go out for bookings.",
    },
  ],
  loop: {
    header: "Meet, remember, invite.",
    intro: "A visit can become a regular. Give the customer a way to find you again.",
    payoff: "Share your card, let a customer book a time, and keep their details handy for the next visit.",
  },
  pricing: {
    header: 'One honest price.',
    intro: pricingIntro('When your business starts charging for bookings or a shop, that is Business.'),
    rows: [
      { kind: 'crew', name: 'Crew', detail: CREW_ROW_DETAIL },
      { kind: 'business', name: 'Business', detail: BUSINESS_ROW_DETAIL, featured: true },
      { kind: 'resonance', name: '+ Vera AI', detail: 'AI that works for you' },
    ],
    breakEvenCaption: breakEvenCaption('the customers you bring in yourself'),
    note: "Your plan subscription is separate from card processing and the finder’s fee. The finder’s fee applies once, to the first purchase from a customer the network introduces. Review your plan and transaction fees before you confirm. You can export your contacts.",
  },
  faq: [
    { q: 'Do I need to be technical?', a: "No. Start with your name and your hours. Add the rest when you’re ready." },
    { q: 'What does it actually cost?', a: costAnswer('your own bookings and sales') },
    { q: 'Where is Frequency available?', a: `Frequency is in open beta in ${FOUNDING_PLACE} now, so you can open your Space today. The official launch is ${OPENING_DATE_LABEL}.` },
    { q: 'Can I take my contacts with me?', a: 'Yes, any time. Download a VCard or export your whole list.' },
    { q: 'Will my customers need to download anything?', a: 'No. They book and pay from a link.' },
    { q: 'What if I also sell things or run events?', a: "It grows with you. The same Space handles a shop, tickets and check-in when you're ready." },
    { q: 'Is my customer information private?', a: 'Yes. Your contacts are yours, held securely, never sold.' },
  ],
  finalCta: {
    header: "Put your business on one page.",
    subhead: "Share your hours, take bookings and keep in touch with the customers you meet.",
  },
}



const CLUBS_FUNNEL: FunnelConfig = {
  slug: 'clubs-and-groups',
  niche: 'clubs',
  archetypes: ['host_connector'],
  hero: {
    eyebrow: 'For clubs and groups',
    h1: "You keep the group going. Let the admin stop eating the fun.",
    seoTitle: "Meetups, members and dues for clubs and groups",
    subhead:
      "Share your meetups, welcome new members and keep everyone in the loop. Give your group a page that is more than a chat thread.",
    trustLine: '0% on your own audience, plus card processing.',
  },
  metaDescription:
    "Build community through meetups. Share dates, welcome members and keep in touch on Frequency. For clubs and groups. Start with your Space.",
  problem: {
    header: "The group runs on one person and a chat thread. New people can’t find it, and dues are a chase.",
    body: "Meetups get announced three times and still missed. A newcomer asks how to join and nobody answers. Keep your dates, your members and your page together so the group can find itself.",
    caption: "Start with the next gathering.",
  },
  howItWorks: {
    header: "Give your group a front door.",
    steps: [
      { title: "Describe your group.", body: "Add your name, what you do together and how someone joins." },
      { title: "Bring your members.", body: "Import your list or share your Frequency card at the next meetup." },
      { title: "Post the next meetup.", body: "Add the date and take RSVPs. Choose Business when you want to collect dues." },
    ],
    caption: "Start with the next meetup.",
  },
  features: [
    {
      icon: "calendar",
      title: "Post the meetup once.",
      body: "Share the date on your page and the local calendar. Take RSVPs so you know who is coming.",
    },
    {
      icon: "contact",
      title: "Know who is in the group.",
      body: "Members, newcomers and the people who came once live in Contacts, with check-ins on each.",
    },
    {
      icon: "qr",
      title: "Welcome newcomers at the door.",
      body: "Offer your Frequency card so a newcomer can find the group and join on the spot.",
    },
    {
      icon: "spark",
      soft: true,
      title: "Collect dues without the chase.",
      body: "On Business, offer a membership and let people pay from your page. Reminders go out before each meetup.",
    },
  ],
  loop: {
    header: "Meet, remember, invite.",
    intro: "Someone who shows up once can become a regular. Give them a way to find the next meetup.",
    payoff: "Share your card, take an RSVP, and keep the newcomer on your list for next time.",
  },
  pricing: {
    header: 'One honest price.',
    intro: pricingIntro('When your group starts collecting dues or selling tickets, that is Business.'),
    rows: [
      { kind: 'crew', name: 'Crew', detail: CREW_ROW_DETAIL },
      { kind: 'business', name: 'Business', detail: BUSINESS_ROW_DETAIL, featured: true },
      { kind: 'resonance', name: '+ Vera AI', detail: 'AI that works for you' },
    ],
    breakEvenCaption: breakEvenCaption('the members you bring in yourself'),
    note: "Your plan subscription is separate from card processing and the finder’s fee. The finder’s fee applies once, to the first purchase from a customer the network introduces. Review your plan and transaction fees before you confirm. You can export your contacts.",
  },
  faq: [
    { q: 'Do I need to be technical?', a: "No. Start with your name and a meetup. Add the rest when you’re ready." },
    { q: 'What does it actually cost?', a: costAnswer('your own dues and tickets') },
    { q: 'Where is Frequency available?', a: `Frequency is in open beta in ${FOUNDING_PLACE} now, so you can open your Space today. The official launch is ${OPENING_DATE_LABEL}.` },
    { q: 'Can I take my member list with me?', a: 'Yes, any time. Download a VCard or export your whole list.' },
    { q: 'Will members need to download anything?', a: 'No. They RSVP and pay from a link.' },
    { q: 'Do we have to charge anything?', a: 'No. Crew runs your page, meetups and member list, at a price you pick. Business is there when dues or tickets come up.' },
    { q: 'Is member information private?', a: 'Yes. Your contacts are yours, held securely, never sold.' },
  ],
  finalCta: {
    header: "Give your group a front door.",
    subhead: "Post the next meetup, welcome newcomers and keep the whole group in the loop.",
  },
}

const FAITH_FUNNEL: FunnelConfig = {
  slug: 'spiritual-community',
  niche: 'faith',
  archetypes: ['mission_patron'],
  nonprofit: true,
  hero: {
    eyebrow: 'For spiritual communities',
    h1: "Your people already gather. Give them one place to find each other.",
    seoTitle: "Gatherings, groups and giving for spiritual communities",
    subhead:
      "Share your services and small groups, welcome newcomers and offer giving with no finder’s fee, plus card processing.",
    trustLine: 'No finder’s fee on what you raise, plus card processing.',
  },
  metaDescription:
    "Build community through gatherings. Share services, small groups and giving on Frequency. For spiritual communities. Start with your Space.",
  problem: {
    header: "A newcomer walks in on Sunday. By Wednesday nobody has their name.",
    body: "Service times on a website, small groups in a spreadsheet, giving through a third tool. Keep your gatherings, your groups and your people together so a first visit can become belonging.",
    caption: "Start with the next gathering.",
  },
  howItWorks: {
    header: "Start with your gatherings and your people.",
    steps: [
      { title: "Share your community.", body: "Describe who you are, when you gather and how someone can join a group." },
      { title: "Bring your people.", body: "Import your directory or share your Frequency card after a service." },
      { title: "Open giving.", body: "Take one-time and recurring gifts with Crew. Verify your 501(c)(3) status for Non Profit pricing when you sell." },
    ],
    caption: "Start with the next service.",
  },
  features: [
    {
      icon: "calendar",
      title: "Post services and small groups.",
      body: "Share your gatherings on your page and the local calendar. Take sign-ups for a group or a class.",
    },
    {
      icon: "contact",
      title: "Know who is new.",
      body: "Newcomers, members and group leaders live in Contacts, with check-ins so a first visit is remembered.",
    },
    {
      icon: "spark",
      title: "Offer one-time and recurring giving.",
      body: "With Crew, take gifts from your page. There is no platform fee on a gift, only card processing.",
    },
    {
      icon: "envelope",
      soft: true,
      title: "Keep your people informed between gatherings.",
      body: "Send a note about this week, a group that is starting or a way to help. Receipts and recurring-gift reminders go out on their own.",
    },
  ],
  loop: {
    header: "Meet, remember, invite.",
    intro: "A newcomer might join a group, give or bring a friend. Make each next step clear.",
    payoff: "Share your gatherings and ways to give, remember the people you welcome, then tell them what is on next.",
  },
  pricing: {
    header: 'Free to join. Nothing taken on what you raise.',
    intro: `${PLAN_STORY.lines} Giving and tips come with Crew, with no platform fee on what you raise, plus card processing. Selling opens on Business, and verified 501(c)(3) organizations get Non Profit pricing on it, with no finder’s fee.`,
    rows: [
      { kind: 'crew', name: 'Crew', detail: CREW_ROW_DETAIL },
      { kind: 'nonprofit', name: 'Business, Non Profit pricing', detail: 'Selling opens here, for verified 501(c)(3) organizations, with no finder’s fee', featured: true },
      { kind: 'resonance', name: '+ Vera AI', detail: 'AI that works for you' },
    ],
    breakEvenCaption: 'No platform fee on what you raise, only card processing. Verified 501(c)(3) organizations pay no finder’s fee with Non Profit pricing.',
    note: 'We never take a share of your giving. Your people export any time, so you are never locked in.',
  },
  faq: [
    { q: 'Do I need to be technical?', a: "No. Start with your name and a gathering. Add the rest when you’re ready." },
    { q: 'What does it actually cost?', a: `${PLAN_STORY.crewSpace} Giving and tips come with Crew. Selling opens on Business, and verified 501(c)(3) organizations get Non Profit pricing on it, ${P.nonprofit} a month flat, never per seat, with no finder’s fee on what you raise. You always see the full number, nothing hidden.` },
    { q: 'Where is Frequency available?', a: `Frequency is in open beta in ${FOUNDING_PLACE} now, so you can open your Space today. The official launch is ${OPENING_DATE_LABEL}.` },
    { q: 'Do you take a cut of giving?', a: 'No. We never take a share of a gift. Card processing is the only fee, and it goes to the card processor, not to us.' },
    { q: 'Can I take my directory with me?', a: 'Yes, any time. Export your whole list whenever you want.' },
    { q: 'How do we get Non Profit pricing?', a: 'Verify your 501(c)(3) status in your Space settings. Non Profit pricing then applies when you choose Business.' },
    { q: 'Is our directory private?', a: 'Yes. Your contacts are yours, held securely, never sold.' },
  ],
  finalCta: {
    header: "Give your people one place to find each other.",
    subhead: "Share your gatherings, welcome newcomers and offer giving with Crew.",
  },
}



// ── The registry (ADR-591): one config per persona door, keyed by the SAME canonical slug the pricing
// "by who you are" strip and the persona registry use, so every strip card lands on a real, on-topic page
// (never a 404). Adding a door = one config + one row here. ────────────────────────────────────────────
return {
  'coaches-and-healers': COACHES_FUNNEL,
  studios: STUDIOS_FUNNEL,
  'event-hosts': EVENTS_FUNNEL,
  venues: VENUES_FUNNEL,
  nonprofits: NONPROFITS_FUNNEL,
  networks: NETWORKS_FUNNEL,
  'local-businesses': GENERAL_FUNNEL,
  'clubs-and-groups': CLUBS_FUNNEL,
  'spiritual-community': FAITH_FUNNEL,
}
}

/** The code-default configs: the slug list, the tests, and any caller that passes no input. */
const DEFAULT_FUNNEL_CONFIGS = buildFunnelConfigs(defaultPricingInput())
/** Built once per resolved input (a route resolves one per revalidation), never per call. */
const CONFIGS_BY_INPUT = new WeakMap<PricingGridInput, Record<string, FunnelConfig>>()
function funnelConfigsFor(input?: PricingGridInput): Record<string, FunnelConfig> {
  if (!input) return DEFAULT_FUNNEL_CONFIGS
  let built = CONFIGS_BY_INPUT.get(input)
  if (!built) {
    built = buildFunnelConfigs(input)
    CONFIGS_BY_INPUT.set(input, built)
  }
  return built
}

/** The reference build, evaluated against the code defaults (the routing tests read it). */
export const COACHES_FUNNEL: FunnelConfig = DEFAULT_FUNNEL_CONFIGS['coaches-and-healers']

/** Resolve a funnel config by slug, or undefined. PURE. A route passes the pricing input it resolved
 *  from the operator config (SCAN-793); without one the code defaults apply. */
export function getFunnelConfig(slug: string, input?: PricingGridInput): FunnelConfig | undefined {
  return funnelConfigsFor(input)[slug]
}

/** Every funnel slug (drives generateStaticParams + sitemap + llms.txt). PURE. */
export function funnelSlugs(): string[] {
  return Object.keys(DEFAULT_FUNNEL_CONFIGS)
}

/** The assurance-bar items for a config (the nonprofit swap, else the base four). PURE. */
export function assuranceItems(config: FunnelConfig): readonly string[] {
  return config.assuranceBar ?? (config.nonprofit ? ASSURANCE_NONPROFIT : ASSURANCE_BASE)
}

/** The microcopy under a door's call to action (owner 2026-12-02, LIVE-2903): a door's own line when it
 *  has one, else free to join and a Space with Crew, the beta date read from openSpaceLine. A function the
 *  renderer calls, so a warm server or a page built before the beta ends never keeps the beta line after it
 *  (the /for route's ISR window bounds how long a built page can lag). PURE given `at`. */
export function doorMicrocopy(microcopy?: string, at: Date = new Date()): string {
  return microcopy ?? `Free to join. ${openSpaceLine(at)}`
}

/** The Start-free FALLBACK: the Space directory, where a signed-in operator opens a Space. This was
 *  the literal every door button carried until 2026-09-07 (ADR-1238), while the niche destination map sat
 *  with no runtime reader. It survives only for a door whose `niche` has no destination row: running such a
 *  visitor through the induction would land them on the Beta waitlist, which is a worse promise than the
 *  directory. Attribution is cookie-based (first-touch captures the landing URL), so no query param rides. */
export const FUNNEL_START_FALLBACK_HREF = '/spaces'

/** Where a finished operator from THIS niche funnel is admitted: Create-a-Space pre-seeded in the niche's
 *  Mode (OPERATOR-FUNNELS §5 Start-free bridge), NOT the general Beta list. Read from the ONE destination
 *  row (NICHE_FUNNEL_DESTINATIONS) the induction's completion also reads, so the door and the landing
 *  cannot disagree. Undefined for a niche with no row. PURE. */
export function funnelStartDestination(config: FunnelConfig): FunnelDestination | undefined {
  return NICHE_FUNNEL_DESTINATIONS[config.niche]
}

/** The href every Start free button on a door renders (ADR-1238). A door whose niche has a direct destination
 *  row links straight to that row's Space-create path, `/spaces/new?mode=<type>:<variant>`; signed out, the
 *  proxy opens the builder that needs no account with the same query (lib/create-space/door.ts). A door whose
 *  niche has NO row falls back to the Space directory. PURE. (SCAN-1378: this used to describe a /join
 *  sequence link the button stopped building.) */
export function funnelStartHref(config: FunnelConfig): string {
  const destination = funnelStartDestination(config)
  return destination?.mode === 'direct' ? destination.url : FUNNEL_START_FALLBACK_HREF
}
