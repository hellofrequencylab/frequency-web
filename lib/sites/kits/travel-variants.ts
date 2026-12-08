import { TRAVEL_FUNCTIONS, travelFunctionsFor, travelSectionFunction } from '@/lib/sites/travel-functions'
import type { KitPage, SiteKit } from './types'

// THE TRAVEL KIT (`travel-general`, LIVE-3234): the twelve pages of the Travel design export, each in the block order
// frequency/travel-presentation.json `pages` gives it, with the layout the export's templates/website/<Page>.html asks for (a block
// named without one wears its default). Every page is built from the Travel block family (components/page-editor/blocks/travel.tsx),
// so the words a block already seeds stay in one place: a page states only what its template states (the page head's own label,
// headline, line, photo and mark, the gift page's three steps, and Home's rail starting after the featured trip).
//
// FUNCTIONS. A section drawn by a Travel function (lib/sites/travel-functions.ts) is kept only when that function is on: the
// always-on ones stay, a switched one stays only when the kit is built with it. A page that exists for one switched function (Book a
// call, Gift, Alumni) leaves with it. On the live site a kept block still draws nothing until the Space has the rows.
//
// NOT BLOCKS. Three lines of the export's page list are not blocks. The Trip page's paragraph and key facts are drawn by the intro
// block (its own markup, with the next trip's facts under it). The Trips page's month and place filters and the Post page's
// article are not here: per-trip and per-post pages are the export's own follow-up, and until then the Trip page shows the next
// trip and its buttons go to the trip's Frequency event page.
//
// The header and the footer are the site's chrome (components/sites/travel-chrome.tsx), not page blocks; the pages its menu
// leaves out are named in lib/sites/travel-chrome.ts. PRICES are never typed:
// no price, deposit or count is written in this file.

type Block = KitPage['blocks'][number]
/** One section of a page: the block, the layout the template asks for ('' for the block's default), and the page's own words. */
type Section = readonly [type: string, variant?: string, props?: Record<string, unknown>]

const photo = (name: string) => `/sites/travel/photos/${name}.webp`
/** The export's page head `opts`: label, title, text, photo (with its crop) and the seal's mark. */
const head = (label: string, title: string, text: string, pic: string, mark: string, crop = ''): Section => ['TravelPageHead', 'photo', { label, title, text, image: photo(pic), crop, mark }]

/** The switched functions the twelve pages draw, by id. The kit turns all of them on unless told otherwise. */
const TRAVEL_KIT_SWITCHED: readonly string[] = TRAVEL_FUNCTIONS.filter((f) => f.on === 'switched').map((f) => f.id)

interface PageSpec {
  slug: string
  label: string
  description: string
  /** The switched function the whole page exists for; off, the page leaves the kit. */
  needs?: string
  sections: readonly Section[]
}

// `contact` is the site's own Contact page (RESERVED_WEBSITE_SLUGS), so the kit's Contact page lives at `ask`, like every kit's.
const TRAVEL_KIT_PAGES: readonly PageSpec[] = [
  {
    slug: 'home', label: 'Home', description: 'Small group trips: the next dates, the hosts and what a week feels like.',
    sections: [['TravelHero', 'full'], ['TravelPerks', 'intro', { label: 'Hi, we are {{name|Travel}}' }], ['TravelTripFeature'], ['TravelTrips', 'rail', { afterFeatured: true }], ['TravelSteps', 'route'], ['TravelHosts'], ['TravelPostcards', 'wall'], ['TravelLetter', 'band'], ['TravelClose', 'band']],
  },
  {
    slug: 'trips', label: 'Trips', description: 'Every trip on the calendar, with dates, beds left and prices.',
    sections: [
      head('Trips', 'Where do you want to wake up?', 'Every trip we have coming, with dates, beds left and prices right there.', 'cove', 'compass'),
      ['TravelTrips', 'timeline'], ['TravelPlaces', 'list'], ['TravelPastTrips'], ['TravelLetter', 'band'], ['TravelClose', 'center'],
    ],
  },
  {
    slug: 'trip', label: 'The trip', description: 'The next trip, day by day: what is covered, the rooms and how to get there.',
    sections: [
      ['TravelHero', 'trip'],
      ['TravelPerks', 'intro', {
        label: 'The trip in one paragraph',
        text: 'Picture seven days in a house above a cove. You swim before breakfast, do very little after lunch, and stay at the table long after dark. You arrive a little frazzled. You leave rested, salty and with eleven new friends.',
        ticker: [], rows: [], tripFacts: true,
      }],
      ['TravelItinerary'], ['TravelIncluded'], ['TravelRooms', 'deposit'], ['TravelBeforeYouGo'], ['TravelFirstDay'], ['TravelHosts'], ['TravelGettingThere'],
      ['TravelFaq', 'accordion'], ['TravelPostcards', 'quote'], ['TravelClose', 'band'], ['TravelBookBar'],
    ],
  },
  {
    slug: 'about', label: 'About', description: 'Who we are, who you will meet and why we keep going back to the same few places.',
    sections: [
      head('About', 'We just really like a long table', 'Who we are, who you will meet, and why we keep going back to the same few places.', 'table', 'table'),
      ['TravelStory', 'long'], ['TravelPerks', 'strip'], ['TravelStatement', 'photo'], ['TravelHosts'], ['TravelPartners'], ['TravelPlaces', 'list'], ['TravelBusiness'], ['TravelClose', 'band'],
    ],
  },
  {
    slug: 'book-a-call', label: 'Book a call', description: 'Fifteen minutes with a host before you decide anything.', needs: 'call',
    sections: [
      head('Book a call', "Not sure? Let's just talk.", 'Pick a time, bring your questions, wear your slippers. Nothing to pay and nothing to prepare.', 'host', 'heart', '50,30,1'),
      ['TravelCall', 'page'], ['TravelPostcards', 'quote'], ['TravelFaq', 'two-column'], ['TravelHosts', 'grid'], ['TravelClose', 'center'],
    ],
  },
  {
    slug: 'field-notes', label: 'Field notes', description: 'Small stories, packing lists and the people who make these trips what they are.',
    sections: [
      head('Field notes', 'Stories from the road', 'Small stories, packing lists, and the people who make these trips what they are.', 'arrival', 'letter'),
      ['TravelJournal', 'featured'], ['TravelJournal', 'list'], ['TravelLetter', 'band'], ['TravelTrips', 'rail'],
    ],
  },
  {
    slug: 'post', label: 'A field note', description: 'One field note, and the rest of the notes under it.',
    sections: [
      ['TravelPageHead', 'plain', { label: 'Field note', title: 'What we learned from the coast weeks', text: 'Fewer plans, longer dinners, and why the do nothing day is staying.', image: '' }],
      ['TravelJournal', 'list'], ['TravelLetter', 'band'],
    ],
  },
  {
    slug: 'gallery', label: 'Gallery', description: 'Real frames from real trips.',
    sections: [
      head('Gallery', 'This is what it actually looks like', 'Real frames from real trips. Nobody posed, a few people squinted.', 'fire', 'camera'),
      ['TravelGallery', 'mosaic'], ['TravelGallery', 'sheet'], ['TravelPastTrips'], ['TravelPostcards', 'quote'], ['TravelClose', 'center'],
    ],
  },
  {
    slug: 'gift', label: 'Gift a trip', description: 'A gift card toward any trip. They pick the dates.', needs: 'gift',
    sections: [
      head('Gift a trip', 'Know someone who needs a week off?', 'Give them one. A gift card toward any trip, and they pick the dates.', 'room', 'heart'),
      ['TravelGift'],
      ['TravelSteps', 'route', {
        label: 'How it works', title: 'Three steps',
        rows: [
          { title: 'Pick an amount', body: 'Any amount, toward any trip.' },
          { title: 'We email the card', body: 'To you or straight to them, with a code.' },
          { title: 'They pick a trip', body: 'The code comes off their room at checkout. Easy.' },
        ],
      }],
      ['TravelTrips', 'rail'], ['TravelFaq', 'two-column'],
    ],
  },
  {
    slug: 'alumni', label: 'Alumni', description: 'For people who have traveled with us and want to keep the feeling going.', needs: 'alumni',
    sections: [
      head('Alumni', 'Miss the table already?', 'A little plan for people who have traveled with us and want to keep the feeling going.', 'fire', 'flame'),
      ['TravelAlumni', 'tiers'], ['TravelGroup'], ['TravelPrep'], ['TravelTrips', 'rail'], ['TravelPostcards'],
    ],
  },
  {
    slug: 'ask', label: 'Contact', description: 'Ask us anything. A real person reads every message.',
    sections: [
      head('Contact', 'Come say hi', 'Ask us anything. A real person reads every message, usually with a coffee.', 'arrival', 'letter', '46,28,1'),
      ['TravelAsk', 'form'], ['TravelCall'], ['TravelPlaces', 'band'], ['TravelBusiness'],
    ],
  },
  { slug: 'not-found', label: 'Off the map', description: 'The page for a wrong turn.', sections: [['Travel404']] },
]

/** The Travel kit. `switched` names the switched functions that are on (all of them by default); an always-on function is on
 *  for every Travel site. A section whose function is off is dropped, and so is a page that exists for one. */
export function travelKit(switched: readonly string[] = TRAVEL_KIT_SWITCHED): SiteKit {
  const on = new Set(travelFunctionsFor((id) => switched.includes(id), () => true).map((f) => f.id))
  const owned = (type: string, variant?: string) => {
    const fn = travelSectionFunction(type, variant)
    return fn === undefined || on.has(fn)
  }
  // A layout a switched function owns ("TravelRooms:deposit") falls back to the block's default layout when that function is off,
  // so the rooms stay and only the two-payment note leaves.
  const settle = (s: Section): Section | null => (owned(s[0], s[1]) ? s : s[1] && owned(s[0]) ? [s[0], undefined, s[2]] : null)
  const pages: KitPage[] = TRAVEL_KIT_PAGES.filter((p) => !p.needs || on.has(p.needs)).map((p) => ({
    slug: p.slug,
    label: p.label,
    seo: { title: p.label, description: p.description },
    // Contact inside the kit is the kit's own page; every other link a block seeds already names a kit page.
    blocks: p.sections.map(settle).filter((s): s is Section => s !== null).map(([type, variant, props]): Block => ({ type, props: { ...(variant ? { variant } : {}), ...(type === 'TravelAsk' ? { buttonHref: '~/ask' } : {}), ...props } })),
  }))
  return {
    id: 'travel-general', version: 1, theme: 'Travel', niche: 'general',
    label: 'Trips', description: 'Twelve pages for small group trips: the next dates, the rooms, the hosts and a call before anyone decides.',
    pages,
  }
}
