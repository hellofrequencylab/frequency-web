// ── THE FUNNEL AND MARKETING PAGES' OWN SHARE CARDS (SCAN-1612) ──────────────────────────────────
//
// Until 2026-12-10 every one of these pages shared the general Frequency card, so a link to Post Your
// Event, the walkthrough or pricing previewed exactly like the home page. Each now has its own card,
// drawn by app/cards/opengraph-image/[...key]/route.tsx under the key `page/<slug>`: the page's own
// promise in the Stage layout over a photograph from the brand library.
//
// DATA ONLY. Pages read `pageCardKey` for their metadata, so this module imports nothing that renders.
// Copy follows docs/CONTENT-VOICE.md: plain, warm, no em dashes, no prices (a price typed here would
// drift from lib/pricing). The photo is a path under public/, fetched over HTTP by the card route so no
// function traces the photo library from disk (lib/og/local-image.ts explains that trap).

type PageCard = {
  /** The pill, top left. */
  kicker: string
  /** The card's headline. Under ~44 characters keeps it at the large size. */
  title: string
  /** One plain line under the headline. */
  line: string
  /** The button, bottom right. */
  cta: string
  /** A photograph under public/, full bleed under the Stage scrim. */
  photo: string
}

const P = '/brand/frequency/photos'
const S = '/images/site'

export const PAGE_CARDS = {
  // /join, the general sign-up door: frequ.co/signup and every invite land here. A group photo of
  // real members so the card reads as people, not software (Daniel 12-11).
  join: {
    kicker: "You're invited",
    title: 'Your people are here',
    line: 'Circles and events across North County. Free to join.',
    cta: 'Join free',
    photo: `${P}/boc-group-blue-sky.jpg`,
  },
  'the-community': {
    kicker: 'For people',
    title: 'Find your people',
    line: 'Circles and events in North County. Free to join.',
    cta: 'Explore',
    photo: `${P}/gathering-05.jpg`,
  },
  spaces: {
    kicker: 'For spaces',
    title: 'Let the people looking for you find you',
    line: 'Your classes, Circles and events on the North County calendar.',
    cta: 'Start',
    photo: `${P}/boc-circle-sunset.jpg`,
  },
  features: {
    kicker: 'Features',
    title: 'Five apps for one class? Use one.',
    line: 'Your page, calendar, check-in, email and payments in one place.',
    cta: 'See how',
    photo: `${P}/day-park-yoga.jpg`,
  },
  stories: {
    kicker: 'Stories',
    title: 'Hosts and Spaces, in their own words',
    line: 'Run a Circle or a Space? Tell us what happened.',
    cta: 'Share yours',
    photo: `${P}/boc-group-hug.jpg`,
  },
  themes: {
    kicker: 'Theme Kits',
    title: 'Your site should look like you',
    line: 'One look for your website, Spotlight and emails.',
    cta: 'Pick a feel',
    photo: `${P}/night-string-lights-web.jpg`,
  },
  'free-spotlight': {
    kicker: 'Free Spotlight',
    title: 'Your own page, live in 3 minutes',
    line: 'Your name, what you do and every link, on one page. Free.',
    cta: 'Make one',
    photo: `${P}/day-beach-hoop.jpg`,
  },
  'launch-your-website': {
    kicker: 'Launch your website',
    title: 'A real website, live in 5 minutes',
    line: 'Pick a look, write a headline, go live at your own address.',
    cta: 'Launch',
    photo: `${P}/boc-beach-yoga.jpg`,
  },
  'email-marketing': {
    kicker: 'Email',
    title: 'Your first email, written in 4 minutes',
    line: 'A note to the people who came once. It waits until you press Send.',
    cta: 'Write one',
    photo: `${P}/boc-writing-cushions.jpg`,
  },
  'create-a-space': {
    kicker: 'Create a Space',
    title: 'A home for what you run',
    line: 'Its own page, events, Circles and an email list. Live in 5 minutes.',
    cta: 'Create',
    photo: `${P}/boc-garden-rugs.jpg`,
  },
  'post-your-event': {
    kicker: 'Post your event',
    title: 'Your event on the calendar in 3 minutes',
    line: 'A sound bath, a workshop, a pop-up. Type it once, share one link.',
    cta: 'Post it',
    photo: `${P}/boc-beach-sound-bath.jpg`,
  },
  'start-a-series': {
    kicker: 'Start a series',
    title: 'Your weekly class, set once',
    line: 'Pick the day and time once. It shows up every week, with one link.',
    cta: 'Start',
    photo: `${P}/day-meditation-circle.jpg`,
  },
  'launch-your-business': {
    kicker: 'Launch your business',
    title: 'Your whole business, live in 12 minutes',
    line: 'Website, Spotlight and Space, built while you watch. Free to start.',
    cta: 'Launch',
    photo: `${P}/boc-circle-arms-up.jpg`,
  },
  walkthrough: {
    kicker: 'Walkthrough',
    title: 'See Frequency in 15 minutes',
    line: 'A free video walkthrough with the Frequency team. Bring your questions.',
    cta: 'Book a time',
    photo: `${P}/boc-small-circle.jpg`,
  },
  pricing: {
    kicker: 'Pricing',
    title: 'Your own people are always free',
    line: 'Three plans. People join free, and you never pay on your own people.',
    cta: 'See plans',
    photo: `${P}/boc-circle-dusk.jpg`,
  },
  about: {
    kicker: 'About',
    title: 'Get people together. Do things on purpose.',
    line: 'The story behind Frequency and the people building it.',
    cta: 'Read',
    photo: `${P}/gathering-08.jpg`,
  },
  for: {
    kicker: 'Who it is for',
    title: 'One home for the people you gather',
    line: 'Coaches, studios, hosts, venues, Non Profits and networks.',
    cta: 'Find yours',
    photo: `${P}/gathering-10.jpg`,
  },
  mindless: {
    kicker: 'Mindless',
    title: 'Five calm minutes, right now',
    line: 'A breathing timer. No account, nothing to install.',
    cta: 'Breathe',
    photo: `${S}/nature-viewing-sunset.jpg`,
  },
  'north-county-san-diego': {
    kicker: 'North County San Diego',
    title: 'Local groups and events near you',
    line: 'Encinitas, Carlsbad, Oceanside, Escondido and around.',
    cta: 'Explore',
    photo: `${S}/sunset-surf.jpg`,
  },
  'launch-school': {
    kicker: 'Launch School',
    title: 'Free courses that get your business open',
    line: 'Launch 101 and 102. Every step sets up the real thing.',
    cta: 'Start free',
    photo: `${P}/boc-circle-dusk.jpg`,
  },
  courses: {
    kicker: 'Creator Lab',
    title: 'Free training for people who gather others',
    line: 'Live workshops and short courses on the business and craft of hosting.',
    cta: 'Start free',
    photo: `${P}/boc-writing-cushions.jpg`,
  },
  'courses-business-of-community': {
    kicker: 'Course',
    title: 'The Business of Community 101',
    line: 'A four-week live workshop for anyone who gathers people.',
    cta: 'Join',
    photo: `${P}/boc-circle-dusk.jpg`,
  },
  vs: {
    kicker: 'Compare',
    title: 'Frequency vs the tools you know',
    line: 'Side by side with Meetup, Eventbrite, Partiful and the rest.',
    cta: 'Compare',
    photo: `${S}/community-dinner.jpg`,
  },
  loneliness: {
    kicker: 'Guide',
    title: 'High-functioning loneliness, explained',
    line: 'Feeling lonely around other people, and what actually helps.',
    cta: 'Read',
    photo: `${S}/sunset-surf.jpg`,
  },
  'friendship-as-an-adult': {
    kicker: 'Guide',
    title: 'How to make friends as an adult',
    line: 'Why it got hard, and the simple habit that makes it easy again.',
    cta: 'Read',
    photo: `${S}/group-of-friends.jpg`,
  },
  'how-to-build-community': {
    kicker: 'Guide',
    title: 'How to build community',
    line: 'Start small, meet often, and give people a reason to come back.',
    cta: 'Read',
    photo: `${S}/community-1.jpg`,
  },
  'how-to-start-a-circle': {
    kicker: 'Guide',
    title: 'How to start a Circle',
    line: 'Pick a thing to do, a time and a place. Then keep showing up.',
    cta: 'Read',
    photo: `${S}/meditation-circle-outdoor.jpg`,
  },
  'how-to-be-more-social': {
    kicker: 'Guide',
    title: 'How to be more social',
    line: 'Start with something to do. The talking takes care of itself.',
    cta: 'Read',
    photo: `${S}/outdoor-group.jpg`,
  },
  discover: {
    kicker: 'Discover',
    title: 'What is happening in North County',
    line: 'Circles, events, practices and the places that host them.',
    cta: 'Explore',
    photo: `${P}/gathering-06.jpg`,
  },
  'discover-circles': {
    kicker: 'Circles',
    title: 'Groups that keep meeting',
    line: 'Find a Circle near you in North County San Diego. Free to join.',
    cta: 'Find one',
    photo: `${P}/boc-small-circle.jpg`,
  },
  'discover-events': {
    kicker: 'Events',
    title: 'Things to do this week',
    line: 'Classes, circles and gatherings across North County San Diego.',
    cta: 'See events',
    photo: `${P}/day-park-yoga.jpg`,
  },
  events: {
    kicker: 'Events',
    title: 'Things to do this week',
    line: 'Classes, circles and gatherings across North County San Diego.',
    cta: 'See events',
    photo: `${P}/day-park-yoga.jpg`,
  },
  'discover-journeys': {
    kicker: 'Journeys',
    title: 'Practices that change a week',
    line: 'Short guided Journeys you can start today, free.',
    cta: 'Start one',
    photo: `${P}/boc-lawn-rest.jpg`,
  },
  'discover-topics': {
    kicker: 'Channels',
    title: 'Find your thing',
    line: 'Movement, spirit, creativity, health and more, each with its own Circles.',
    cta: 'Explore',
    photo: `${P}/day-beach-hoop.jpg`,
  },
  'discover-practices': {
    kicker: 'Practices',
    title: 'A few calm minutes a day',
    line: 'Small practices for body, mind, spirit and expression.',
    cta: 'Try one',
    photo: `${S}/meditation-circle.jpg`,
  },
  'discover-spaces': {
    kicker: 'Spaces',
    title: 'Businesses and nonprofits near you',
    line: 'Studios, healers, venues and groups that host in North County.',
    cta: 'Explore',
    photo: `${P}/boc-garden-rugs.jpg`,
  },
  'discover-spaces-business': {
    kicker: 'Spaces',
    title: 'Businesses on Frequency',
    line: 'Studios, gyms, practitioners and brands with classes and memberships.',
    cta: 'Explore',
    photo: `${S}/lab-storefront.jpg`,
  },
  'discover-spaces-nonprofit': {
    kicker: 'Spaces',
    title: 'Non Profits on Frequency',
    line: 'Mission-driven groups raising support and running programs.',
    cta: 'Explore',
    photo: `${P}/boc-group-hug.jpg`,
  },
  'discover-cities': {
    kicker: 'Cities',
    title: 'Find your people by city',
    line: 'Encinitas, Carlsbad, Oceanside, San Diego and around.',
    cta: 'Pick a city',
    photo: `${S}/sunset.jpg`,
  },
} as const satisfies Record<string, PageCard>

type PageCardSlug = keyof typeof PAGE_CARDS

export function isPageCardSlug(slug: string): slug is PageCardSlug {
  return Object.prototype.hasOwnProperty.call(PAGE_CARDS, slug)
}

/** The card key for a page path ("/post-your-event" -> "page/post-your-event", "/discover/events" ->
 *  "page/discover-events"), or null when the page has no card of its own and keeps the general card. */
export function pageCardKey(path: string): string | null {
  const slug = path.replace(/^\/+|\/+$/g, '').replace(/\//g, '-')
  return isPageCardSlug(slug) ? `page/${slug}` : null
}
