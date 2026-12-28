import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { TravelKitSpotlightLayout, TravelSpaceBand, travelSpaceLive } from './travel-kit-layouts'
import { TRAVEL_SPOTLIGHT_CSS } from './travel-kit-layouts-css'
import { TRAVEL_FUNCTIONS, TRAVEL_SPACE_TABS, TRAVEL_SPOTLIGHT_DOOR_ORDER } from '@/lib/sites/travel-functions'
import type { SpaceContentData } from '@/lib/spaces/content-data'
import type { CommerceProduct } from '@/lib/commerce/types'
import { travelShopRows } from '@/lib/sites/travel-live-from'
import { asSpotlightLayoutId, isTravelKitLayout, spaceLayoutId, spaceLooksFor, spotlightLayoutsFor, type TravelKitLayoutId } from '@/lib/spotlight/layouts'
import { themeOfLayout } from '@/lib/spotlight/space-accent'
import { TRAVEL_SPOTLIGHT_HEADLINE, travelMemberSpotlightContent, travelSpotlightDoors, type TravelSpotlightContent } from '@/lib/spotlight/travel-kit-content'
import { TRAVEL_SPACE_PAGE_CSS, TRAVEL_SPACE_TAB_CARDS, travelSpacePage, type TravelSpaceLive } from '@/lib/spotlight/travel-space-page'
import { themesForSpace } from '@/lib/theme/site-style'
import { THEME_PRESETS, validateSpotlightTheme } from '@/lib/spotlight/theme'

// LIVE-3233: the Travel Spotlight. All six layouts draw with a filled Space and with an empty one, in the export's markup; the
// doors follow the export's order with three functions on and with seven; nothing prints "Sample", a price it was not handed,
// a raw colour or a banned word. Since LIVE-4911 a member Spotlight may store a Travel layout, drawn from the member's own parts.

const KEYS = ['stack', 'card-wall', 'story', 'calendar-first', 'shop-front', 'profile'] as const
const RAW_COLOR = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/
const BANNED = /\b(yoga|rave|temple|energy|tribe|journeys?|transform\w*|midnight)\b/i
const strip = (html: string) => html.replace(/<style>[\s\S]*?<\/style>/g, '')
// The words a visitor reads (a photo crop is a CSS transform, which is not copy).
const words = (html: string) => strip(html).replace(/<[^>]+>/g, ' ')
const draw = (key: string, c: TravelSpotlightContent) => renderToStaticMarkup(<TravelKitSpotlightLayout layout={`travel-kit:${key}` as TravelKitLayoutId} content={c} />)

const at = (fn: { id: string }) => `/spaces/slowcoast/${fn.id}`
const ALL = travelSpotlightDoors(() => true, () => true, at)
const BARE = travelSpotlightDoors(() => false, () => false, at)

const base: TravelSpotlightContent = {
  name: 'Slow Coast', line: 'Small trips with good people.', initial: 'S', logo: null, cover: null, headline: 'Small trips with good people.', about: '', mode: 'day',
  doors: [], trips: [], hosts: [], gift: null, shop: [], letterSlug: 'slowcoast',
}
const filled: TravelSpotlightContent = {
  ...base,
  cover: '/sites/travel/photos/hero.webp',
  about: 'One house, one long table.',
  doors: ALL,
  trips: [
    { id: 'a', title: 'Seven slow days on the coast', mon: 'Mar', day: '14', status: 'open', left: 4, group: 12, href: '/events/coast' },
    { id: 'b', title: 'Clay, fire and the long table', mon: 'May', day: '02', status: 'few', left: 2, group: 10, href: '/events/desert' },
    { id: 'c', title: 'A third trip', mon: 'Sep', day: '18', status: 'soldout', left: 0, group: 12, href: null },
  ],
  hosts: [{ name: 'Marisol', init: 'M', photo: null, guide: false }, { name: 'Dev', init: 'D', photo: null, guide: false }, { name: 'Tomas', init: 'T', photo: null, guide: true }],
}
// An empty Space: no trips, no notes, nothing switched on. Only the letter has somewhere to go.
const empty: TravelSpotlightContent = { ...base, line: null, headline: TRAVEL_SPOTLIGHT_HEADLINE, doors: BARE.filter((d) => d.id === 'letter').map((d) => ({ ...d, href: '#letter' })) }

describe('Travel Spotlight doors', () => {
  it('follow the export order with seven functions on', () => {
    expect(ALL.map((d) => d.id)).toEqual(['trips', 'call', 'group', 'gift', 'journal', 'letter', 'reviews'])
    expect(ALL.map((d) => d.id)).toEqual([...TRAVEL_SPOTLIGHT_DOOR_ORDER])
    for (const d of ALL) {
      const fn = TRAVEL_FUNCTIONS.find((f) => f.id === d.id)!
      expect([d.label, d.why, d.icon], d.id).toEqual([fn.door, fn.why, fn.icon])
      expect(d.photo, d.id).toMatch(/^\/sites\/travel\/photos\/(hero|host|fire|table|arrival|room|cove)\.webp$/)
    }
  })

  it('show three doors when nothing is switched on, in the same order', () => {
    expect(BARE.map((d) => d.id)).toEqual(['trips', 'letter', 'reviews'])
    // A switch without the rows, or the rows without the switch, opens nothing.
    expect(travelSpotlightDoors(() => true, () => false, at).map((d) => d.id)).toEqual(['trips', 'letter', 'reviews'])
    expect(travelSpotlightDoors(() => false, () => true, at).map((d) => d.id)).toEqual(['trips', 'journal', 'letter', 'reviews'])
    // A door with nowhere to go is not drawn.
    expect(travelSpotlightDoors(() => true, () => true, (fn) => (fn.id === 'gift' ? null : at(fn))).map((d) => d.id)).not.toContain('gift')
  })
})

describe('Travel Spotlight layouts', () => {
  it.each(KEYS)('%s draws for a filled Space and for an empty one', (key) => {
    for (const [state, c] of [['filled', filled], ['empty', empty]] as const) {
      const html = draw(key, c)
      const body = strip(html)
      expect(html, state).toContain('data-house-theme="travel"')
      expect(html).toContain(`data-layout="travel-kit:${key}"`)
      expect(body).toContain('class="sp tv"')
      expect(body.match(/<h1/g), `${key} ${state}`).toHaveLength(1)
      expect(body).toContain('Slow Coast')
      expect(body, `${key} ${state}`).not.toMatch(/sample/i)
      expect(body, `${key} ${state}`).not.toContain('$')
      expect(body).not.toMatch(RAW_COLOR)
      expect(words(html)).not.toMatch(BANNED)
      expect(body).not.toMatch(/—|What's On/)
      expect(body).not.toContain('href="#"')
      expect(body).toContain('Made with Frequency')
      // The letter door opens the sign-up on the page itself.
      expect(body).toContain('id="letter"')
    }
  })

  it('writes the export markup class for class', () => {
    const stack = strip(draw('stack', filled))
    expect(stack).toContain('<div class="sp-id"><span class="tv-avatar tv-avatar--lg" aria-hidden="true">S</span><h1>Slow Coast</h1><p>Small trips with good people.</p></div>')
    expect(stack).toContain('<nav class="sp-doors" aria-label="Doors"><a class="sp-door sp-door--first" href="/spaces/slowcoast/trips">')
    expect(stack).toContain('<rect x="4.5" y="3" width="15" height="18" rx="3.5"></rect><path d="M8.5 8h7M8.5 12h7M8.5 16h4"></path></svg><span><b>Field notes</b>')
    expect(stack).not.toContain('aria-hidden="true"></svg>')
    expect(stack).toContain('<span><b>Upcoming trips</b><small>Dates, beds left and prices</small></span>')
    expect(stack.match(/class="sp-door[ "]/g)).toHaveLength(7)
    expect(stack).not.toContain('Next dates coming soon')
    const wall = strip(draw('card-wall', filled))
    expect(wall).toContain('<nav class="sp-wall" aria-label="Doors">')
    expect(wall.match(/<figure class="tv-postcard"/g)).toHaveLength(7)
    expect(wall).toContain('<figcaption>Gift a trip</figcaption>')
    const story = strip(draw('story', filled))
    expect(story).toContain('<div class="sp-story"><figure class="tv-ph tv-ph--45">')
    expect(story).toContain('<div class="sp-story__note"><span class="tv-label tv-label--accent">Slow Coast</span><h1 style="margin-top:8px">Small trips with good people.</h1></div>')
    expect(story).not.toContain('sp-door--first')
    const cal = strip(draw('calendar-first', filled))
    expect(cal).toContain('<div class="sp-id sp-id--left">')
    expect(cal).toContain('<div class="tv-stack"><span class="tv-label tv-label--accent">Upcoming trips</span><div class="sp-cal"><a class="tv-card" href="/events/coast"><span class="tv-stamp" aria-hidden="true"><span>Mar</span><b>14</b></span><div><h3>Seven slow days on the coast</h3>')
    expect(cal).toContain('4 of 12 spots left')
    expect(cal).toContain('2 spots left')
    // Two trips, and the trips door steps aside for them.
    expect(cal).not.toContain('A third trip')
    expect(cal.match(/class="sp-door[ "]/g)).toHaveLength(6)
    const shop = strip(draw('shop-front', filled))
    expect(shop).not.toContain('sp-shop')
    expect(shop).not.toContain('Gift card')
    expect(shop.match(/class="sp-door[ "]/g)).toHaveLength(6)
    const profile = strip(draw('profile', filled))
    expect(profile).toContain('<p style="text-align:center">One house, one long table. Run by Marisol, Dev and Tomas.</p>')
    expect(profile).toContain('<div class="tv-faces" style="justify-content:center"><span class="tv-avatar" aria-hidden="true">M</span>')
    expect(profile).toContain('<span class="tv-avatar tv-avatar--gold" aria-hidden="true">T</span>')
    expect(profile).toContain('<a class="tv-btn tv-btn--lg tv-btn--block" href="/spaces/slowcoast/trips">Upcoming trips</a><div class="sp-links">')
  })

  it('says the next dates are coming when the Space has no trip, and invents none', () => {
    const stack = strip(draw('stack', empty))
    expect(stack).toContain('<div class="tv-empty" style="padding:22px"><h3>Next dates coming soon</h3><p class="tv-small">Hop on the letter and you will hear first.</p></div>')
    expect(stack).not.toContain('sp-door--first')
    expect(stack.match(/class="sp-door[ "]/g)).toHaveLength(1)
    expect(strip(draw('calendar-first', empty))).toContain('Next dates coming soon')
    expect(strip(draw('story', empty))).toContain(TRAVEL_SPOTLIGHT_HEADLINE.replace("'", '&#x27;'))
    expect(strip(draw('profile', empty))).not.toContain('tv-faces')
  })

  it('prints a price only when a live gift card hands it one, and product names without prices', () => {
    const c: TravelSpotlightContent = { ...filled, gift: { amount: '$100', href: '/spaces/slowcoast/shop' }, shop: [{ id: 'p1', name: 'The coast field guide', image: null, href: null }, { id: 'p2', name: 'Trip kit', image: null, href: null }, { id: 'p3', name: 'Cove print', image: null, href: null }] }
    const shop = strip(draw('shop-front', c))
    expect(shop).toContain('<dl class="tv-stub tv-perf" style="margin:0;grid-template-columns:1fr auto"><div><dt>They pick the dates</dt><dd>From $100</dd></div></dl>')
    expect(shop).toContain('<span class="tv-stamp tv-stamp--gold" aria-hidden="true"><span>Any</span><b>trip</b></span>')
    expect(shop.match(/class="tv-prod"/g)).toHaveLength(2)
    expect(shop.match(/\$/g)).toHaveLength(1)
    expect(shop).not.toContain('Gift a trip</b>')
  })

  it('wears Night on data-time and ships the export sheet untouched by hand', () => {
    expect(draw('stack', { ...filled, mode: 'night' })).toContain('data-time="night"')
    expect(strip(draw('stack', filled))).not.toContain('data-time')
    expect(TRAVEL_SPOTLIGHT_CSS).not.toMatch(RAW_COLOR)
    expect(TRAVEL_SPOTLIGHT_CSS).toContain('[data-house-theme="travel"] .sp-door--first{border:0!important;background:var(--tv-action-primary)')
    expect(TRAVEL_SPOTLIGHT_CSS).toContain('[data-house-theme="travel"] .share--wide{width:1200px;height:630px')
    expect(TRAVEL_SPOTLIGHT_CSS.split('\n').every((l) => !l.trim() || l.startsWith('/*') || l.startsWith('[data-house-theme="travel"]'))).toBe(true)
    for (const f of ['travel-kit-layouts.tsx', '../../lib/spotlight/travel-kit-content.ts']) expect(readFileSync(new URL(f, import.meta.url), 'utf8'), f).not.toMatch(RAW_COLOR)
  })
})

describe('Travel on a Space', () => {
  const space = (theme: string, slug = 'slowcoast') => ({ slug, name: 'Slow Coast', brandName: null, brandLogoUrl: null, coverImageUrl: null, entitlements: {}, preferences: { siteStyle: { theme } } })
  const live: TravelSpaceLive = { trips: filled.trips, hosts: filled.hosts, about: 'One house.', bookHref: '/spaces/slowcoast/book', circles: true, reviews: true, programs: true }

  it('is registered with six layouts and offered to every Space (LIVE-3245)', () => {
    expect(spotlightLayoutsFor('travel').map((l) => l.id)).toEqual(KEYS.map((k) => `travel-kit:${k}`))
    expect(spaceLooksFor('travel').map((l) => l.look)).toEqual([...KEYS])
    expect(spaceLayoutId('travel', 'story')).toBe('travel-kit:story')
    expect(isTravelKitLayout('travel-kit:stack')).toBe(true)
    expect(themeOfLayout('travel-kit:stack')).toBe('travel')
    // Every Space is offered the theme since LIVE-3245, and a Space that wears it gets its page; a Space in another theme
    // draws nothing of Travel's.
    expect(themesForSpace('slowcoast').some((t) => t.id === 'travel')).toBe(true)
    expect(travelSpacePage(space('travel'), { tagline: null }, live)).not.toBeNull()
    expect(travelSpacePage(space('new-world'), { tagline: null }, live)).toBeNull()
  })

  it('reads trips, faces and open doors from the Space live rows only', () => {
    const data = {
      spaceId: 's', aboutShort: 'One house.', reviews: { average: null, count: 0, latest: [], all: [] }, faqs: [],
      events: [{ id: 'e1', slug: 'coast', title: 'Seven slow days on the coast', startsAt: '2027-03-14T15:00:00', endsAt: '2027-03-21T12:00:00', capacity: 12, going: 8 }, { id: 'e0', slug: 'old', title: 'Last year', startsAt: '2026-03-14T15:00:00' }],
      booking: { enabled: true, href: '/spaces/slowcoast/book' }, community: [], team: [{ profileId: 'p', name: 'Marisol', handle: null, avatarUrl: null, role: 'admin' }],
    } as unknown as SpaceContentData
    const l = travelSpaceLive(data, 'https://slowcoast.example', new Date('2027-01-10T12:00:00Z'))
    expect(l.trips).toEqual([{ id: 'e1', title: 'Seven slow days on the coast', mon: 'Mar', day: '14', status: 'open', left: 4, group: 12, href: 'https://slowcoast.example/events/coast' }])
    expect(l.hosts).toEqual([{ name: 'Marisol', init: 'M', photo: null, guide: false }])
    expect([l.bookHref, l.circles, l.reviews, l.programs]).toEqual(['https://slowcoast.example/spaces/slowcoast/book', false, false, false])
  })

  it('dresses only the header band and the tab body cards, and renames no tab', () => {
    expect(TRAVEL_SPACE_TAB_CARDS.map((t) => t.tab)).toEqual([...TRAVEL_SPACE_TABS])
    expect(TRAVEL_SPACE_TAB_CARDS[0]).toMatchObject({ tab: "What's happening", on: 'always' })
    expect(TRAVEL_SPACE_TAB_CARDS.filter((t) => t.on === 'switched').map((t) => t.tab)).toEqual(['Book', 'Groups', 'Programs', 'Shop', 'Membership'])
    expect(TRAVEL_SPACE_PAGE_CSS).not.toMatch(RAW_COLOR)
    expect(TRAVEL_SPACE_PAGE_CSS).not.toMatch(/fq-|tv-sample/)
    // Every rule is the band's, the identity row's or the tab body's: no bar, rail or tab is styled.
    for (const sel of TRAVEL_SPACE_PAGE_CSS.match(/\[data-house-theme="travel"\][^{,]*/g) ?? []) expect(sel).toMatch(/^\[data-house-theme="travel"\](\.sx-band|\.sx-body| \.sx-id)/)
    const band = strip(renderToStaticMarkup(<TravelSpaceBand name="Slow Coast" line="Small trips with good people." cover="/sites/travel/photos/cove.webp" logo={null} mode="day" />))
    expect(band).toContain('<header class="sx-band tv" data-house-theme="travel"><figure class="tv-ph tv-ph--169">')
    expect(band).toContain('<div class="sx-id"><span class="tv-avatar tv-avatar--lg" aria-hidden="true">S</span><div><h1>Slow Coast</h1><p style="margin-top:6px">Small trips with good people.</p></div></div>')
    expect(band).not.toMatch(/sample/i)
  })
})

describe('Travel on a member Spotlight (LIVE-4911)', () => {
  const member = { name: 'Marisol Vega', avatar: '/a.jpg', cover: '/c.jpg', bio: 'I take small groups to the coast.\nTwelve years of it.' }

  it('lets a member Spotlight store all six layouts, and the Travel preset starts on the Stack', () => {
    for (const k of KEYS) expect(asSpotlightLayoutId(`travel-kit:${k}`)).toBe(`travel-kit:${k}`)
    expect(validateSpotlightTheme({ layout: 'travel-kit:story' }).layout).toBe('travel-kit:story')
    expect(THEME_PRESETS.find((p) => p.id === 'travel')?.theme.layout).toBe('travel-kit:stack')
  })

  it('draws from the member own parts: hosted trips with no invented counts, the trips door only while they host one', () => {
    const c = travelMemberSpotlightContent({ ...member, hosted: [{ id: 'e1', slug: 'coast-week', title: 'Coast week', starts_at: '2027-03-14T15:00:00' }] })
    expect([c.name, c.line, c.logo, c.cover, c.headline, c.letterSlug]).toEqual(['Marisol Vega', 'I take small groups to the coast.', '/a.jpg', '/c.jpg', 'I take small groups to the coast.', null])
    expect(c.trips).toEqual([{ id: 'e1', title: 'Coast week', mon: 'Mar', day: '14', status: 'open', left: null, group: null, href: '/events/coast-week' }])
    expect(c.doors.map((d) => [d.id, d.href])).toEqual([['trips', '/events/coast-week']])
    expect([c.hosts, c.gift, c.shop]).toEqual([[], null, []])
    const none = travelMemberSpotlightContent({ ...member, bio: null, hosted: [] })
    expect(none.doors).toEqual([])
    expect(none.headline).toBe(TRAVEL_SPOTLIGHT_HEADLINE)
    for (const k of KEYS) {
      const html = words(draw(k, none))
      expect(html, k).not.toMatch(/sample|letter/i)
      expect(words(draw(k, c)), k).not.toMatch(/sample|spots left|\$/i)
    }
  })
})

describe('Travel Space Spotlight gift card and shop (LIVE-4913)', () => {
  const space = (shop: boolean) => ({ slug: 'slowcoast', name: 'Slow Coast', brandName: null, brandLogoUrl: null, coverImageUrl: null, entitlements: shop ? {} : { shop: false }, preferences: { siteStyle: { theme: 'travel' } } })
  const product = (id: string, title: string, priceCents: number, gift = false) => ({ id, title, description: null, priceCents, currency: 'usd', status: 'active', productKind: gift ? 'digital' : 'physical', metadata: gift ? { delivery: { mode: 'gift_card' } } : {}, category: null, images: gift ? [] : [`/p/${id}.jpg`] }) as unknown as CommerceProduct
  const data = { spaceId: 's', aboutShort: '', reviews: { average: null, count: 0, latest: [], all: [] }, faqs: [], events: [], booking: null, community: [], team: [] } as unknown as SpaceContentData
  const products = [product('g2', 'Gift a long weekend', 90000, true), product('g1', 'Gift a trip', 45000, true), product('k', 'Packing kit', 4500)]

  it('reads the cheapest gift card and the products by the website rule, links on the Space host', () => {
    const l = travelSpaceLive(data, 'https://slowcoast.example', new Date('2027-01-10T12:00:00Z'), products)
    expect(l.gift?.href).toBe('https://slowcoast.example/market/g1')
    expect(l.gift?.amount).toBe(travelShopRows(products).amounts[0])
    expect(l.shop).toEqual([{ id: 'k', name: 'Packing kit', image: '/p/k.jpg', href: 'https://slowcoast.example/market/k' }])
    expect(travelSpaceLive(data, '', new Date('2027-01-10T12:00:00Z')).gift).toBeNull()
  })

  it('opens the gift door and fills the Shop front only with the shop on and rows behind it', () => {
    const l = travelSpaceLive(data, '', new Date('2027-01-10T12:00:00Z'), products)
    const on = travelSpacePage(space(true), { tagline: null }, l)
    if (!on) throw new Error('no page')
    expect(on.doors.find((d) => d.id === 'gift')?.href).toBe('/market/g1')
    expect(on.gift?.href).toBe('/market/g1')
    expect(on.shop.map((p) => p.name)).toEqual(['Packing kit'])
    expect(words(draw('shop-front', on))).toContain('Gift a trip')
    const off = travelSpacePage(space(false), { tagline: null }, l)
    expect([off?.gift, off?.shop, off?.doors.some((d) => d.id === 'gift')]).toEqual([null, [], false])
    const bare = travelSpacePage(space(true), { tagline: null }, travelSpaceLive(data, '', new Date('2027-01-10T12:00:00Z')))
    expect([bare?.gift, bare?.shop, bare?.doors.some((d) => d.id === 'gift')]).toEqual([null, [], false])
  })
})
