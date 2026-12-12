// GOOGLE'S VIEW OF THE FREQUENCY DESIGN'S CODED PAGES (ADR-1737). Under SITE_DESIGN=frequency the
// bodies of /, /the-community and /spaces are coded design pages (components/frequency/site/pages),
// while their metadata and JSON-LD were still written for the DAWN page-editor document they replaced:
// /spaces published an Article whose headline was the DAWN title, /the-community promised "four Pillars"
// the page no longer shows, and / published a WebPage headlined by the DAWN hero. This table is the
// Frequency half of each, read ONLY on the Frequency branch, so a DAWN build's output is untouched.
//
// THE RULE: every string here is what the visible Frequency page says (its h1, its lede, its breadcrumb
// labels), so the search result, the share card and the structured data describe the page a visitor
// lands on. Nothing is dated, rated, priced or counted: a landing page has none of those facts.
// Descriptions follow the editorial length budget (scripts/check-seo.mjs Scan E);
// search engines may choose or rewrite their own snippets, with no fixed display limit.
// titles never re-append the site name the root template adds, and no copy uses an em dash.

import type { Metadata } from 'next'
import { breadcrumbSchema, webPageSchema } from '@/lib/jsonld'
import { CATEGORY_LINE, FOUNDING_PLACE, OG_SITE, ROOT_OG_IMAGES } from '@/lib/site'
import { pageCardKey } from '@/lib/og/page-cards'
import { shareCardImages, twitterCardImages } from '@/lib/og/share-card-url'

export interface FrequencyPageSeo {
  /** Canonical path. */
  path: string
  /** The <title> (the root template appends " · Frequency"). */
  title: string
  /** The meta description, under 160 characters. */
  description: string
  /** The share-card title (OpenGraph and X). */
  shareTitle: string
  /** The visible h1, as plain text. */
  headline: string
  /** The visible lede under the h1, verbatim. The WebPage node's description. */
  lede: string
  /** The visible breadcrumb trail after Home, as the page labels it. Empty on the home page. */
  crumbs: { name: string; path: string }[]
  /** A page's own 1200x630 share card under public/ (a theme page's: lib/themes/share-cards.ts draws it, and its test pins these paths). Absent: the root card. */
  shareImage?: string
}

export const FREQUENCY_PAGE_SEO = {
  // components/frequency/site/pages/home/frequency-home.tsx. The hero is sided (Browse / Host); the
  // first-paint side is Host (owner 2026-12-02: the pages speak to creators and hosts first), so the page
  // node reads that side's h1 and lede. app/page.tsx reads the
  // title and description here as the coded fallback under the operator's page-content row for `/`.
  home: {
    path: '/',
    // Owner ruling 2026-10-19 (SCAN-1017): the title tag carries the search words; "Community Collective"
    // stays the words under the mark (SITE_TAGLINE) and the logo lockup, not the <title>.
    // Owner ruling 2026-11-16 (SCAN-1206): the title names the founding place (FOUNDING_PLACE in
    // lib/site.ts; the test holds the two together), because "near you" is a place no query contains.
    title: 'Frequency · Local groups and events in North County San Diego',
    // The home page's own description (SCAN-1206). SITE_DESCRIPTION stays the site-wide sentence (root
    // layout, Organization and WebSite JSON-LD, llms-full.txt); this one opens on the same category line
    // and names the place. Under 160 characters (the test measures it).
    description: `${CATEGORY_LINE} Find Circles and community events in ${FOUNDING_PLACE}. Try a walk, a class or a regular gathering. Free to join.`,
    shareTitle: 'Frequency · Local groups and events in North County San Diego',
    headline: 'Build circles, not walls.',
    lede: 'Your dates in one app, payments in another, your people in a group chat. Bring it all into one place, and onto your town’s calendar.',
    crumbs: [],
  },
  // components/frequency/site/pages/people/frequency-people.tsx ("Home / For people").
  community: {
    path: '/the-community',
    title: `Find community groups and Circles in ${FOUNDING_PLACE}`,
    description:
      'Find community groups, local Circles and events around something you like doing. Try a walk, a class or a regular gathering. Free to join.',
    shareTitle: 'For people · Frequency',
    headline: 'A hundred contacts. No one to call on a Tuesday.',
    lede: 'Yoga, sound baths, breathwork, ecstatic dance, a Saturday hike. Find one this week in Encinitas, Carlsbad, Oceanside or Escondido. Free to join.',
    crumbs: [{ name: 'For people', path: '/the-community' }],
  },
  // components/frequency/site/pages/spaces/frequency-spaces.tsx ("Home / For spaces").
  spaces: {
    path: '/spaces',
    title: 'Spaces for businesses, studios and organizations',
    description:
      'Give your community a place to find your next class, Circle or event. Share dates on the local calendar and keep in touch with people who come.',
    shareTitle: 'For spaces · Frequency',
    headline: 'You’ve built a community. Let the people looking for one find it.',
    lede: 'Your schedule in one app, payments in another, your people in a group chat. One Space puts your classes, circles and events on the North County calendar.',
    crumbs: [{ name: 'For spaces', path: '/spaces' }],
  },
  // The Frequency-only routes (DAWN answers 404 on each). /features keeps the title and description it
  // shipped with; the entry adds the WebPage node its visible hero supports.
  features: {
    path: '/features',
    // Not the bare word (SCAN-678): 'Features · Frequency' names nothing a query contains.
    title: 'Features for community gatherings and local groups',
    description:
      'Host community gatherings with Frequency: get found, gather, teach, get paid and keep in touch. Or find a local Circle or event to try, free.',
    shareTitle: 'Features · Frequency',
    headline: 'Five apps for one class? Use one.',
    lede: 'For teachers, healers and hosts in North County. Get found, gather, teach, get paid and keep in touch, all in one place. Open a feature to see the steps.',
    crumbs: [{ name: 'Features', path: '/features' }],
  },
  // /stories has no published story yet: the page is an empty state and an invitation ("No stories
  // here yet", "Tell us your story"). The title and description say exactly that, and the WebPage
  // reads the empty state's own paragraph, so no result promises stories a visitor will not find.
  stories: {
    path: '/stories',
    title: 'Stories: tell us yours',
    description:
      'The first Frequency stories are being written now. Run a Circle or a Space? Tell us what happened, in your own words, and we may feature it.',
    shareTitle: 'Stories: tell us yours · Frequency',
    headline: 'Hosts and Spaces, in their own words.',
    lede: 'Host a Circle or run a community Space? Tell us what happened. We have no published stories here yet.',
    crumbs: [{ name: 'Stories', path: '/stories' }],
  },
  themes: {
    path: '/themes',
    title: 'Theme Kits: pick the look for your Spotlight, Space and website',
    description:
      'Theme Kits for teachers, healers and hosts in North County: one look for your website, Spotlight and emails. See what is ready.',
    shareTitle: 'Frequency Theme Kits: pick a feel for your whole site',
    headline: 'Your site should look like you. Pick a feel.',
    lede: 'Teachers, healers and hosts in North County: one look for your website, Spotlight and emails. Pick a feel, then see what is ready.',
    crumbs: [
      { name: 'For Spaces', path: '/spaces' },
      { name: 'Theme Kits', path: '/themes' },
    ],
  },
  freeSpotlight: {
    path: '/free-spotlight',
    title: 'Free Spotlight: your own page with all your links, in 3 minutes',
    description:
      'Make a free Spotlight: your name, one line about what you do and your links on one page. Share it in your bio, on a card or with a QR code.',
    shareTitle: 'Make a free Spotlight on Frequency',
    headline: 'Your own page, live in 3 minutes.',
    lede: 'Five links in your bio and nobody clicks? Teachers, healers and makers in North County: one link with your name, what you do and where to find you. Free.',
    crumbs: [{ name: 'Free Spotlight', path: '/free-spotlight' }],
  },
  launchWebsite: {
    path: '/launch-your-website',
    title: 'Launch Your Website: a real site at your own address, in 5 minutes',
    description:
      'Launch your website on Frequency: pick a look, write your headline and go live at your own frequencylocal.com address in about 5 minutes. Comes with Crew.',
    shareTitle: 'Launch your website on Frequency',
    headline: 'A real website, live in 5 minutes.',
    lede: 'Still sending people to an Instagram bio? Teachers, healers and hosts in North County: pick a look, write a headline, and your site goes live at its own address.',
    crumbs: [{ name: 'Launch Your Website', path: '/launch-your-website' }],
  },
  emailMarketing: {
    path: '/email-marketing',
    title: 'Email Marketing: write your first email in 4 minutes',
    description:
      'Write your first email on Frequency in about 4 minutes. It waits as a draft with your list until you press Send, so people who came once hear from you again.',
    shareTitle: 'Email your people with Frequency',
    headline: 'Your first email, written in 4 minutes.',
    lede: 'Came to one class, then went quiet? For teachers and hosts in North County: write your people a note. It waits as a draft until you press Send.',
    crumbs: [{ name: 'Email Marketing', path: '/email-marketing' }],
  },
  createSpace: {
    path: '/create-a-space',
    title: 'Create a Space: a home for your group, business or cause',
    description:
      'Open a Space on Frequency in about 5 minutes: its own page, events, circles and an email list for your people. It comes with Crew.',
    shareTitle: 'Create a Space on Frequency',
    headline: 'A home for what you run, live in 5 minutes.',
    lede: 'For teachers, healers and hosts in North County. Classes on Instagram, payments on Venmo, your people in a group text? Put it all in one Space.',
    crumbs: [
      { name: 'For Spaces', path: '/spaces' },
      { name: 'Create a Space', path: '/create-a-space' },
    ],
  },
  postEvent: {
    path: '/post-your-event',
    title: 'Post Your Event: a class, workshop or gathering in 3 minutes',
    description:
      'Post your event on Frequency in about 3 minutes: what it is, where and when. It gets its own page to share and a place on your calendar.',
    shareTitle: 'Post your event on Frequency',
    headline: 'Your next event, on the calendar in 3 minutes.',
    lede: 'For teachers, healers and hosts in North County. A sound bath, a workshop, a pop-up? Type it once and send people one link.',
    crumbs: [{ name: 'Post Your Event', path: '/post-your-event' }],
  },
  startSeries: {
    path: '/start-a-series',
    title: 'Start a Series: a weekly class or circle in 4 minutes',
    description:
      'Start a weekly class or circle on Frequency in about 4 minutes: pick the day and time once and it shows up every week, with one link for all of it.',
    shareTitle: 'Start a weekly series on Frequency',
    headline: 'Your weekly class, on the calendar in 4 minutes.',
    lede: 'For teachers, healers and hosts in North County. Same class or circle every week? Set it once and it shows up every week, with one link for all of it.',
    crumbs: [{ name: 'Start a Series', path: '/start-a-series' }],
  },
  launchBusiness: {
    path: '/launch-your-business',
    title: 'Launch Your Business: website, Spotlight and Space in 12 minutes',
    description:
      'Build your website and Spotlight while you watch. Name it, say what you offer, add a few photos. Free, and a private draft until you activate it.',
    shareTitle: 'Launch your business on Frequency',
    headline: 'Your whole business, live in 12 minutes.',
    lede: 'For coaches, healers, studios and hosts in North County. Bookings in one app, payments in another, people in a group text? Build one home for all of it.',
    crumbs: [
      { name: 'For Spaces', path: '/spaces' },
      { name: 'Launch Your Business', path: '/launch-your-business' },
    ],
  },
  midnight: {
    path: '/themes/nocturne',
    title: 'Nocturne: design it once, wear it on every surface',
    description:
      'Nocturne is a Theme Kit for any business that gathers people. Your Spotlight, Space, website and emails all wear one look, and you change it once.',
    shareTitle: 'Nocturne: design it once, same theme everywhere',
    headline: 'Design it once. Same theme everywhere.',
    lede: 'One complete theme for any business that gathers people. Your link in bio, your Space on Frequency, your own website and your emails, all reading one profile. Change it once and every surface follows.',
    shareImage: '/brand/theme-share/midnight.jpg',
    crumbs: [
      { name: 'For Spaces', path: '/spaces' },
      { name: 'Themes', path: '/themes' },
      { name: 'Nocturne', path: '/themes/nocturne' },
    ],
  },
  designer: {
    path: '/themes/designer',
    title: 'Designer: design it once, wear it on every surface',
    description:
      'The Designer Theme Kit is for studios, interiors, architecture, gardens and brands. Spotlight, Space, website and emails wear one look, changed once.',
    shareTitle: 'Designer: design it once, same theme everywhere',
    headline: 'Design it once. Same theme everywhere.',
    lede: 'Your link in bio, your Space, your website and your emails each look a little different. The Designer Theme Kit gives studios, interiors, architecture, gardens and brands one look to wear on all of them, read from one profile. Change it once and the surfaces marked ready follow.',
    shareImage: '/brand/theme-share/designer.jpg',
    crumbs: [
      { name: 'For Spaces', path: '/spaces' },
      { name: 'Themes', path: '/themes' },
      { name: 'Designer', path: '/themes/designer' },
    ],
  },
  network: {
    path: '/themes/network',
    title: 'Network: design it once, wear it on every surface',
    description:
      'The Network Theme Kit is for networking groups, clubs and mixers. Your Spotlight, Space, website and emails wear one look, changed once.',
    shareTitle: 'Network: design it once, same theme everywhere',
    headline: 'Design it once. Same theme everywhere.',
    lede: 'Your link in bio, your Space, your website and your emails each look a little different. The Network Theme Kit gives networking groups, clubs, mixers, coworking spaces and the people who run them one look to wear on all of them, read from one profile. Change it once and the surfaces marked ready follow.',
    shareImage: '/brand/theme-share/network-kit.jpg',
    crumbs: [
      { name: 'For Spaces', path: '/spaces' },
      { name: 'Themes', path: '/themes' },
      { name: 'Network', path: '/themes/network' },
    ],
  },
  temple: {
    path: '/themes/temple',
    title: 'Temple: design it once, wear it on every surface',
    description:
      'The Temple Theme Kit is for temples, studios, retreats, clubs and markets. Your Spotlight, Space, website and emails wear one look, changed once.',
    shareTitle: 'Temple: design it once, same theme everywhere',
    headline: 'Design it once. Same theme everywhere.',
    lede: 'Your link in bio, your Space, your website and your emails each look a little different. The Temple Theme Kit gives temples, studios, retreats, clubs, markets and anyone who brings people together one look to wear on all of them, read from one profile. Change it once and the surfaces marked ready follow.',
    shareImage: '/brand/theme-share/temple-kit.jpg',
    crumbs: [
      { name: 'For Spaces', path: '/spaces' },
      { name: 'Themes', path: '/themes' },
      { name: 'Temple', path: '/themes/temple' },
    ],
  },
  newWorld: {
    path: '/themes/new-world',
    title: 'New World: design it once, wear it on every surface',
    description:
      'New World is the theme every new Space starts in. Your Spotlight, Space, website and emails wear one look, changed once.',
    shareTitle: 'New World: design it once, same theme everywhere',
    headline: 'Design it once. Same theme everywhere.',
    lede: 'Your link in bio, your Space, your website and your emails each look a little different. New World is the theme every new Space starts in: studios, coaches, hosts, venues, non-profits and networks, one look to wear on all four, read from one profile. Night to start, Day when you want it. Change it once and every surface follows.',
    shareImage: '/brand/theme-share/new-world.jpg',
    crumbs: [
      { name: 'For Spaces', path: '/spaces' },
      { name: 'Themes', path: '/themes' },
      { name: 'New World', path: '/themes/new-world' },
    ],
  },
} as const satisfies Record<string, FrequencyPageSeo>

/** The page's Metadata under Frequency: title, description, canonical, OpenGraph and X card, all from
 *  the one entry so they cannot disagree. The share image is the page's own card where it has one. */
export function frequencyPageMetadata(seo: FrequencyPageSeo): Metadata {
  // A page's own image (a theme card) wins; then the page's own drawn card (SCAN-1612); then the root.
  const cardKey = seo.shareImage ? null : pageCardKey(seo.path)
  const ogImages = seo.shareImage
    ? [{ url: seo.shareImage, width: 1200, height: 630, alt: seo.shareTitle }]
    : cardKey
      ? shareCardImages(cardKey, seo.shareTitle)
      : ROOT_OG_IMAGES
  const xImages = seo.shareImage ? [seo.shareImage] : cardKey ? twitterCardImages(cardKey) : null
  return {
    // The home title is the whole brand line, so it opts out of the "%s · Frequency" template.
    title: seo.path === '/' ? { absolute: seo.title } : seo.title,
    description: seo.description,
    alternates: { canonical: seo.path },
    openGraph: {
      ...OG_SITE,
      images: ogImages,
      title: seo.shareTitle,
      description: seo.description,
      url: seo.path,
      type: 'website',
    },
    twitter: {
      card: 'summary_large_image',
      title: seo.shareTitle,
      description: seo.description,
      ...(xImages ? { images: xImages } : {}),
    },
  }
}

/** The page's JSON-LD under Frequency: the visible breadcrumb (when the page shows one) and a WebPage
 *  node read from the visible h1 and lede. FAQPage nodes are NOT here: the bodies that show questions
 *  emit their own beside the questions, so the schema can never out-claim the page. */
export function frequencyPageJsonLd(seo: FrequencyPageSeo): Record<string, unknown>[] {
  return [
    ...(seo.crumbs.length ? [breadcrumbSchema(seo.crumbs)] : []),
    webPageSchema({ path: seo.path, name: seo.title, headline: seo.headline, description: seo.lede }),
  ]
}
