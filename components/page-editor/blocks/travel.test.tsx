import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { TRAVEL_KIT_CSS } from '@/components/sites/travel-kit-css'
import { TRAVEL_CSS, travelEditorCss } from '@/components/sites/travel-css'
import type { TravelLive, TravelLiveRoom, TravelLiveRow, TravelLiveTrip } from '@/lib/sites/travel-live'
import { travelBlocks } from './travel'

// LIVE-3231: the Travel block family. Every block draws from its default props in every layout it offers; with no live rows
// nothing prints a price, a "Sample" label or a count; a block for a switched function draws nothing until the Space has the
// rows AND the switch; and the rows the Space does have reach the page with their own prices.

const links = { origin: 'https://frequency.example', slug: 'slowcoast', siteBase: '', pages: ['home', 'trips', 'about', 'contact', 'book-a-call'], contactHref: '/contact', bookHref: null, email: null }
const NOW = new Date('2027-01-10T12:00:00Z')
type Cfg = { render: (p: Record<string, unknown>) => React.ReactNode; defaultProps: Record<string, unknown>; fields: Record<string, { options?: { value: string }[] }> }
const cfg = (type: string) => travelBlocks[type] as unknown as Cfg
const layouts = (type: string) => (cfg(type).fields.variant?.options ?? []).map((o) => o.value)
function draw(type: string, props: Record<string, unknown> = {}, space: Record<string, unknown> | undefined = {}) {
  const c = cfg(type)
  return renderToStaticMarkup(<>{c.render({ ...c.defaultProps, id: 'x', ...props, puck: { metadata: { links, space } } })}</>)
}

// The blocks read the clock to tell a coming trip from a past one, so the tests hold it still.
beforeAll(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
})
afterAll(() => {
  vi.useRealTimers()
})

/** The 37 blocks and their layouts, as frequency/travel-presentation.json names them (the first layout is the default). */
const FAMILY: Record<string, string[]> = {
  TravelHeader: ['bar', 'over'], TravelPageHead: ['photo', 'plain'], TravelFooter: ['full'], TravelBookBar: ['bar'], Travel404: ['center'],
  TravelHero: ['full', 'split', 'stack', 'trip'], TravelPerks: ['intro', 'strip'], TravelStatement: ['photo', 'plain'], TravelStory: ['long', 'short'], TravelSteps: ['route', 'rows'],
  TravelTripFeature: ['featured'], TravelTrips: ['rail', 'cards', 'agenda', 'timeline', 'list'], TravelPastTrips: ['strip'], TravelPlaces: ['list', 'band', 'chapters'],
  TravelItinerary: ['days'], TravelIncluded: ['split'], TravelRooms: ['tiers', 'deposit'], TravelBeforeYouGo: ['rows'], TravelFirstDay: ['card'], TravelGettingThere: ['rows'], TravelArrival: ['card'],
  TravelHosts: ['hosts', 'grid'], TravelPartners: ['band'], TravelGroup: ['card'], TravelPostcards: ['wall', 'quote', 'figures'], TravelGallery: ['mosaic', 'sheet', 'carousel'],
  TravelCall: ['card', 'page'], TravelAsk: ['form', 'card'], TravelFaq: ['two-column', 'accordion'], TravelBusiness: ['strip'],
  TravelLetter: ['band', 'inline'], TravelJournal: ['list', 'featured'], TravelPrep: ['route'], TravelAlumni: ['card', 'tiers'], TravelGift: ['featured'], TravelShop: ['grid', 'featured'], TravelClose: ['band', 'center'],
}

const trip = (id: string, startsAt: string, o: Partial<TravelLiveTrip> = {}): TravelLiveTrip => ({ id, slug: id, title: `Trip ${id}`, startsAt, endsAt: null, location: 'Pacific coast', description: 'Salt on your skin by breakfast.', capacity: 12, going: 8, priceLabel: 'From $2,400', coverUrl: 'https://cdn.example/t.jpg', ...o })
const row = (name: string, o: Partial<TravelLiveRow> = {}): TravelLiveRow => ({ id: name, name, body: '', price: '', meta: '', href: null, image: null, ...o })
const room = (name: string, o: Partial<TravelLiveRoom> = {}): TravelLiveRoom => ({ id: name, name, meta: 'Two single beds', price: '$2,400', left: 4, of: 8, status: 'open', image: null, href: '/events/coast#rooms', ...o })

/** The travel bag the site render attaches (lib/sites/travel-live.ts): every function on, every row present. */
const BAG: TravelLive = {
  trips: [trip('coast', '2027-03-14T15:00:00', { endsAt: '2027-03-21T14:00:00' }), trip('desert', '2027-05-02T15:00:00', { going: 10, priceLabel: 'From $1,950' })],
  past: [trip('coast26', '2026-10-10T15:00:00', { priceLabel: null })],
  rooms: { on: true, rows: [room('Shared room'), room('Private room', { price: '$3,100', left: 0, status: 'soldout' })] },
  deposit: { on: true, amount: '$500', due: 'Feb 1, 2027' },
  travelerForm: { on: true },
  checkin: { on: true },
  gift: { on: true, amounts: ['$100', '$250', '$500'], href: '/market/gift' },
  plans: { on: true, rows: [row('Alumni', { price: '$12 a month', body: 'Early access · The alumni group', href: '/spaces/slowcoast/memberships' })] },
  shop: { on: true, rows: [row('Field guide', { price: '$18', meta: '48 pages', href: '/market/p1' })] },
  posts: { on: true, rows: [row('The short packing list', { meta: 'Packing. 3 min read', body: 'Eleven things.', href: '/posts/packing' })] },
}

/** A Space with every function on and every row present. */
const FULL = {
  identity: { name: 'Slow Coast' },
  profile: { email: 'hello@slowcoast.example', phone: '555 0100', address: 'Cove Road' },
  team: [{ profileId: 'p1', name: 'Marisol', handle: 'marisol', avatarUrl: null, role: 'admin' }],
  events: [],
  reviews: { latest: [{ id: 'r1', body: 'By dinner I knew five names.', rating: 5, createdAt: '2026-10-17T10:00:00', author: { displayName: 'Jo' } }] },
  faqs: [{ id: 'f1', question: 'Can I come on my own?', answer: 'Please do.' }],
  booking: { enabled: true, href: '/spaces/slowcoast/book' },
  practices: { practices: [], journeys: [{ id: 'j1', slug: 'ease-in', title: 'Ease in' }] },
  community: [{ id: 'c1', slug: 'coast-week', name: 'Coast week, March 2027', memberCount: 8 }],
  travel: BAG,
}

describe('the Travel block family', () => {
  it('holds the 37 blocks of the design export, each with its layouts and its default layout', () => {
    expect(Object.keys(travelBlocks).sort()).toEqual(Object.keys(FAMILY).sort())
    for (const [type, want] of Object.entries(FAMILY)) {
      expect(layouts(type), type).toEqual(want)
      expect(cfg(type).defaultProps.variant, type).toBe(want[0])
    }
  })

  for (const [type, variants] of Object.entries(FAMILY)) {
    for (const variant of variants) {
      it(`${type} (${variant}) draws from its defaults with no live rows: no sample label, no price`, () => {
        for (const space of [{}, undefined]) {
          const html = draw(type, { variant }, space)
          expect(html, type).not.toMatch(/sample/i)
          expect(html, type).not.toContain('$')
          expect(html, type).not.toContain('—')
          expect(html, type).not.toMatch(/undefined|NaN|\[object/)
        }
      })
      it(`${type} (${variant}) draws with every live row present`, () => {
        const html = draw(type, { variant, ...(type === 'TravelGallery' ? { images: [{ image: 'https://cdn.example/g.jpg', alt: 'The cove', crop: '' }] } : {}) }, FULL)
        expect(html, type).not.toBe('')
        expect(html, type).not.toMatch(/sample/i)
        expect(html, type).not.toMatch(/undefined|NaN|\[object/)
      })
    }
  }

  it('draws every block that needs no rows straight from its defaults', () => {
    const NEEDS_ROWS = ['TravelBookBar', 'TravelPastTrips', 'TravelBeforeYouGo', 'TravelArrival', 'TravelHosts', 'TravelGroup', 'TravelPostcards', 'TravelGallery', 'TravelCall', 'TravelFaq', 'TravelBusiness', 'TravelPrep', 'TravelAlumni', 'TravelGift', 'TravelShop']
    for (const [type, variants] of Object.entries(FAMILY)) for (const variant of variants) expect(draw(type, { variant }) === '', `${type} ${variant}`).toBe(NEEDS_ROWS.includes(type))
  })

  it('seeds no banned word, no em dash and no emoji in any default', () => {
    for (const type of Object.keys(FAMILY)) {
      const words = JSON.stringify(cfg(type).defaultProps)
      expect(words, type).not.toMatch(/\b(yoga|rave|temple|energy|tribe|journeys?|transform\w*|midnight)\b/i)
      expect(words, type).not.toMatch(/—|What's On|\p{Extended_Pictographic}/u)
    }
  })
})

describe('the Travel blocks draw nothing for a function with no rows', () => {
  const SWITCHED = ['TravelBeforeYouGo', 'TravelArrival', 'TravelGroup', 'TravelCall', 'TravelPrep', 'TravelAlumni', 'TravelGift', 'TravelShop']
  for (const type of SWITCHED) it(`${type}: nothing with no rows, something with them`, () => {
    for (const variant of FAMILY[type]) {
      expect(draw(type, { variant }), type).toBe('')
      expect(draw(type, { variant }, FULL), type).not.toBe('')
    }
  })

  it('draws nothing when the Space switched the function off, whatever rows it has', () => {
    const off = { ...FULL, booking: { enabled: false, href: '/spaces/slowcoast/book' }, travel: { ...FULL.travel, travelerForm: { on: false }, checkin: { on: false }, gift: { on: false, amounts: ['$100'], href: null }, plans: { on: false, rows: BAG.plans?.rows ?? [] }, shop: { on: false, rows: BAG.shop?.rows ?? [] } } }
    for (const type of ['TravelBeforeYouGo', 'TravelArrival', 'TravelCall', 'TravelAlumni', 'TravelGift', 'TravelShop']) expect(draw(type, {}, off), type).toBe('')
  })

  it('draws nothing for hosts, traveler notes, questions and the gallery until there are some', () => {
    for (const type of ['TravelHosts', 'TravelPostcards', 'TravelFaq', 'TravelGallery', 'TravelPastTrips', 'TravelBusiness']) for (const variant of FAMILY[type]) expect(draw(type, { variant }), `${type} ${variant}`).toBe('')
  })

  it('says "Next dates coming soon" and offers the letter when there are no trips', () => {
    for (const variant of FAMILY.TravelTrips) {
      const html = draw('TravelTrips', { variant })
      expect(html, variant).toContain('Next dates coming soon')
      expect(html, variant).toContain('type="email"')
    }
  })

  it('keeps the honest empty state for rooms, the itinerary and the field notes', () => {
    expect(draw('TravelRooms')).toContain('Rooms open soon')
    expect(draw('TravelItinerary', { rows: [] })).toContain('The day by day is on its way')
    expect(draw('TravelJournal')).toContain('No field notes yet')
  })
})

describe('the Travel blocks read the Space rows', () => {
  it('draws the trips from the bag with their dates, their counts and the tier price, soonest first', () => {
    const html = draw('TravelTrips', { variant: 'cards' }, FULL)
    expect(html).toContain('Trip coast')
    expect(html).toContain('Mar 14 to 21')
    expect(html).toContain('4 of 12 spots left')
    expect(html).toContain('$2,400')
    expect(html.indexOf('Trip coast')).toBeLessThan(html.indexOf('Trip desert'))
    expect(html).not.toContain('Trip coast26')
    expect(html).not.toContain('Next dates coming soon')
  })

  it('reads a ticket number from the list position, never from typed copy', () => {
    const html = draw('TravelTrips', { variant: 'rail' }, FULL)
    expect(html).toContain('No. 001')
    expect(html).toContain('No. 002')
  })

  it('falls back to the Space events when the render attached no travel bag', () => {
    const html = draw('TravelTrips', { variant: 'list' }, { events: [trip('plain', '2027-04-01T10:00:00', { priceLabel: null })] })
    expect(html).toContain('Trip plain')
    expect(html).not.toContain('$')
  })

  it('draws the rooms from the ticket tiers, and the deposit lines only from the deposit tier', () => {
    const tiers = draw('TravelRooms', { variant: 'tiers' }, FULL)
    expect(tiers).toContain('Shared room')
    expect(tiers).toContain('$3,100')
    expect(tiers).toContain('Join the waitlist')
    expect(tiers).not.toContain('$500')
    const deposit = draw('TravelRooms', { variant: 'deposit' }, FULL)
    expect(deposit).toContain('$500')
    expect(deposit).toContain('Feb 1, 2027')
    expect(draw('TravelRooms', { variant: 'deposit' }, { ...FULL, travel: { ...FULL.travel, deposit: { on: false, amount: '$500', due: 'Feb 1, 2027' } } })).not.toContain('$500')
  })

  it('draws the hosts from the Space team, wearing the role the owner wrote beside the same name', () => {
    const html = draw('TravelHosts', { hosts: [{ name: 'marisol', role: 'Local guide', bio: 'Knows every path.', guide: true }, { name: 'Placeholder', role: 'Host' }] }, FULL)
    expect(html).toContain('Marisol')
    expect(html).toContain('Local guide')
    expect(html).toContain('Knows every path.')
    expect(html).not.toContain('Placeholder')
  })

  it('draws the traveler notes from the reviews, the questions from the Space answers, the plans, the shop and the notes from the bag', () => {
    expect(draw('TravelPostcards', { rows: [{ quote: 'Owner typed', who: 'X' }] }, FULL)).toContain('By dinner I knew five names.')
    expect(draw('TravelPostcards', { rows: [{ quote: 'Owner typed', who: 'X' }] }, FULL)).not.toContain('Owner typed')
    expect(draw('TravelFaq', {}, FULL)).toContain('Can I come on my own?')
    expect(draw('TravelAlumni', {}, FULL)).toContain('$12 a month')
    expect(draw('TravelShop', {}, FULL)).toContain('$18')
    expect(draw('TravelShop', {}, FULL)).toContain('https://frequency.example/market/p1')
    expect(draw('TravelJournal', {}, FULL)).toContain('The short packing list')
    expect(draw('TravelGift', {}, FULL)).toContain('$250')
    expect(draw('TravelCall', {}, FULL)).toContain('15 minutes with Marisol')
    expect(draw('TravelGroup', {}, FULL)).toContain('8 travelers have said hello.')
  })

  it('never prints a traveler form answer: the block reads the switch only', () => {
    const html = draw('TravelBeforeYouGo', {}, { ...FULL, travel: { ...FULL.travel, travelerForm: { on: true, answers: [{ name: 'Jo', food: 'no shellfish' }] } } })
    expect(html).toContain('Your answers stay private')
    expect(html).not.toContain('shellfish')
  })
})

describe('the Travel Trips page filters by month and place (LIVE-4950)', () => {
  const three = (o: Partial<TravelLiveTrip>[] = []) => ({
    travel: {
      ...BAG,
      trips: [
        trip('coast', '2027-03-14T15:00:00', { location: 'Pacific coast', ...o[0] }),
        trip('desert', '2027-05-02T15:00:00', { location: 'High desert', ...o[1] }),
        trip('cove', '2027-05-20T15:00:00', { location: 'Pacific coast', ...o[2] }),
      ],
    },
  })

  it('offers month and place chips over three trips, with no script, on every list layout but the rail', () => {
    for (const variant of ['timeline', 'cards', 'agenda', 'list']) {
      const html = draw('TravelTrips', { variant }, three())
      expect(html, variant).toContain('<legend>When</legend>')
      expect(html, variant).toContain('<legend>Where</legend>')
      expect(html, variant).toContain('Mar 2027')
      expect(html, variant).toContain('May 2027')
      expect(html, variant).toContain('High desert')
      expect(html, variant).toContain('type="radio"')
      expect(html, variant).toContain(':has(')
      expect(html, variant).not.toContain('<script')
      expect(html, variant).not.toContain('\u2014')
    }
    expect(draw('TravelTrips', { variant: 'rail' }, three())).not.toContain('<legend>')
  })

  it('tags every trip with its month, its place and the pair', () => {
    const html = draw('TravelTrips', { variant: 'cards' }, three())
    expect(html).toContain('data-fk="m-mar-2027 p-pacific-coast mp-mar-2027--pacific-coast"')
    expect(html).toContain('data-fk="m-may-2027 p-high-desert mp-may-2027--high-desert"')
    expect(html.match(/class="tv-fitem"/g)?.length).toBe(3)
  })

  it('offers no filter under three trips, for one value, or under the featured trip', () => {
    expect(draw('TravelTrips', { variant: 'cards' }, FULL)).not.toContain('<legend>')
    const oneMonth = draw('TravelTrips', { variant: 'cards' }, three([{ startsAt: '2027-05-01T15:00:00' }, {}, {}]))
    expect(oneMonth).not.toContain('<legend>When</legend>')
    expect(oneMonth).toContain('<legend>Where</legend>')
    expect(draw('TravelTrips', { variant: 'cards', afterFeatured: true }, three())).not.toContain('<legend>')
  })

  it('shows the empty note only for a month and place no trip shares', () => {
    const html = draw('TravelTrips', { variant: 'timeline' }, three())
    expect(html).toContain('No trips match both.')
    // Mar 2027 (month 1) has no High desert (place 1, A to Z) trip, so that pair alone turns the note on.
    expect(html).toMatch(/-m-1:checked\):has\(#[a-zA-Z0-9]+-p-1:checked\) \.tv-fempty\{display:block\}/)
    expect(html).not.toMatch(/-m-2:checked\):has\(#[a-zA-Z0-9]+-p-1:checked\) \.tv-fempty/)
  })
})

// LIVE-4910: a trip's own page. On a Travel site with the kit's trip page, a trip card opens the site's own `/events/<slug>`,
// and that page (the bag's `focus`) leads every "the trip" block with the trip in the address.
describe('one page per trip', () => {
  const withTrip = { ...links, pages: [...links.pages, 'trip'] }
  const drawOn = (type: string, props: Record<string, unknown>, space: Record<string, unknown>, l: typeof links) => {
    const c = cfg(type)
    return renderToStaticMarkup(<>{c.render({ ...c.defaultProps, id: 'x', ...props, puck: { metadata: { links: l, space } } })}</>)
  }

  it('links an upcoming trip card to the site trip page only when the site has one', () => {
    expect(drawOn('TravelTrips', { variant: 'cards' }, FULL, withTrip)).toContain('href="/events/coast"')
    expect(drawOn('TravelTrips', { variant: 'cards' }, FULL, links)).toContain('href="https://frequency.example/events/coast"')
    // Off the site's host (the /sites path) item pages are not served, so the card keeps Frequency's event page.
    expect(drawOn('TravelTrips', { variant: 'cards' }, FULL, { ...withTrip, siteBase: '/sites/slowcoast' })).toContain('href="https://frequency.example/events/coast"')
  })

  it('keeps a past trip on the plain event page', () => {
    expect(drawOn('TravelPastTrips', {}, FULL, withTrip)).not.toContain('href="/events/coast26"')
  })

  it('leads with the trip in the address on its own page, and with the next trip anywhere else', () => {
    const focused = { ...FULL, travel: { ...BAG, focus: 'desert' } }
    const hero = drawOn('TravelHero', { variant: 'trip' }, focused, withTrip)
    expect(hero).toContain('Trip desert')
    expect(hero).not.toContain('Trip coast')
    expect(drawOn('TravelHero', { variant: 'trip' }, FULL, withTrip)).toContain('Trip coast')
    // A focus that is not an upcoming trip changes nothing.
    expect(drawOn('TravelHero', { variant: 'trip' }, { ...FULL, travel: { ...BAG, focus: 'nope' } }, withTrip)).toContain('Trip coast')
  })
})

describe('the Travel kit sheet', () => {
  it('loads after the tokens, under the theme marker on a site and the editor marker on the canvas', () => {
    expect(TRAVEL_CSS.endsWith(TRAVEL_KIT_CSS)).toBe(true)
    expect(TRAVEL_CSS.indexOf('--tv-bg-canvas:')).toBeLessThan(TRAVEL_CSS.indexOf(TRAVEL_KIT_CSS))
    expect(TRAVEL_KIT_CSS).toContain('[data-house-theme="travel"] .tv-wrap{')
    expect(travelEditorCss()).toContain('[data-website-theme="Travel"] .tv-wrap{')
    expect(travelEditorCss()).not.toContain('[data-house-theme="travel"]')
  })

  it('keeps the photo scrim, stills motion for a reduced-motion reader and carries no raw colour', () => {
    expect(TRAVEL_KIT_CSS).toContain('--tv-photo-scrim')
    expect(TRAVEL_KIT_CSS).toContain('prefers-reduced-motion')
    expect(TRAVEL_KIT_CSS).not.toMatch(/#5B3FD0/i)
    expect(TRAVEL_KIT_CSS).not.toMatch(/midnight/i)
  })
})
