// The /build pages built in code. One entry per page. Since the library gate (LIVE-3691) the index lists
// build_items rows, not this list; this stays the record of which coded pages exist, and /admin/build-access
// warns when one has no build_items row (a page with no row stays closed).
// A page here must carry LINK_ONLY_ROBOTS, call buildGate and be in PRIVATE_PAGES (lib/how/brief-events.ts);
// it must never be in app/sitemap.ts or the site nav.
import type { PrivatePage } from '@/lib/how/brief-events'

export interface BuildPage {
  href: PrivatePage
  kicker: string
  title: string
  summary: string
  image: string
  imageAlt: string
}

export const BUILD_PAGES: BuildPage[] = [
  {
    href: '/build/creator-beta',
    kicker: 'Launch plan',
    title: 'Creator Beta',
    summary: 'The weekly plan, host and guest journeys, and the decisions leading to launch.',
    image: '/brand/frequency/photos/boc-circle-dusk.jpg',
    imageAlt: 'A group gathering outdoors at dusk',
  },
  {
    href: '/build/vision',
    kicker: 'Partner pitch · Encinitas',
    title: 'The Frequency Vision',
    summary: 'The whole plan for Frequency in Encinitas in seven chapters: the community, the platform, open access, the building and how it is tuned, the business and the structure. The first Lab opens in 2028.',
    image: '/brand/frequency/facilities/biophilic-lounge-day.jpg',
    imageAlt: 'Inside a Frequency Lab, a concept render',
  },
  {
    href: '/build/system-map',
    kicker: 'Interactive map',
    title: 'Frequency system map',
    summary: 'Follow a group of neighbors from their first gathering to a Circle of their own. Explore all five parts of Frequency.',
    image: '/brand/frequency/photos/boc-circle-dusk.jpg',
    imageAlt: 'A Circle gathering at dusk',
  },
  {
    href: '/build/apps',
    kicker: 'App library',
    title: 'Apps',
    summary: 'Explore each Frequency app, its features, proposed access, related apps and development progress.',
    image: '/brand/frequency/photos/night-string-lights-web.jpg',
    imageAlt: 'String lights at night',
  },
  {
    href: '/build/app-catalog',
    kicker: 'Planning preview',
    title: 'App Catalog',
    summary: 'Compare proposed Space budgets, adjust usage across eight app groups and explore personal extras.',
    image: '/brand/frequency/photos/boc-circle-dusk.jpg',
    imageAlt: 'A Circle gathering at dusk',
  },
  {
    href: '/build/how',
    kicker: 'Advisor brief',
    title: 'How Frequency works, and where the money comes from',
    summary: 'For coaches, advisors and partners. How members, hosts and local businesses meet in one network, the first-year revenue, and two calculators you can move.',
    image: '/how-assets/photos/gathering-05.jpg',
    imageAlt: 'A class on a front lawn in Encinitas',
  },
  {
    href: '/build/facilities',
    kicker: 'Partner pitch · Third spaces',
    title: 'Frequency third spaces',
    summary: 'For partners, investors, civic leaders and press. Concept renders of the hall, lounge, café and thermal circuit, the plan to 2028, and a form to get involved.',
    image: '/brand/frequency/facilities/hall-stage-night.jpg',
    imageAlt: 'The hall at night, a concept render',
  },
  {
    href: '/build/lab',
    kicker: 'Partner pitch · The Lab',
    title: 'The Lab',
    summary: 'The third space the community is planning for 2028: heat then cold with other people, three rooms, and why the community comes first and the building second.',
    image: '/images/site/lab-thermal.jpg',
    imageAlt: 'The thermal circuit of the Lab, a concept render',
  },
  {
    href: '/build/governance',
    kicker: 'Owners and candidates',
    title: 'Governance & Org Structure',
    summary: "Who decides, who runs it, who holds it and who owns it: the Women's Council, the COO, the Janitor and the builders, with the org chart, personnel and open decisions.",
    image: '/brand/frequency/photos/day-meditation-circle.jpg',
    imageAlt: 'A meditation circle outdoors in daylight',
  },
  {
    href: '/build/founding',
    kicker: 'Ownership proposal',
    title: 'The Fifth Seat',
    summary: 'What if we owned Frequency together? One $25 seat, one vote and the fifth seat on the board, with the money each season and the launch plan.',
    image: '/brand/frequency/photos/day-meditation-circle.jpg',
    imageAlt: 'Neighbors in an outdoor meditation circle',
  },
  {
    href: '/build/governance/coo',
    kicker: 'Held by Emily Rajcic',
    title: 'Chief Operating Officer',
    summary: 'The role and requirements for the first position after the Janitor: what the COO owns, decision rights, first-year outcomes, and earned ownership. Downloads as a PDF.',
    image: '/brand/frequency/photos/gathering-04.jpg',
    imageAlt: 'A Frequency gathering outdoors',
  },
  {
    href: '/build/governance/coo/job-description',
    kicker: 'Job description',
    title: 'Frequency COO Job Description',
    summary: 'The vision, who the role is for, what the COO holds, how we know it is working, and the path. Downloads as a PDF.',
    image: '/brand/frequency/photos/gathering-04.jpg',
    imageAlt: 'A Frequency gathering outdoors',
  },
]
