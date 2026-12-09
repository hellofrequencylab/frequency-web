import { describe, expect, it } from 'vitest'
import { overlaySpaceOnKit, spaceFactsFromGrid } from './space-kit-page'
import { asSpotlightLook, spaceLayoutId, spaceLooksFor } from './layouts'
import { nextSpotlightPreferences, readSpaceSpotlight } from '@/lib/spaces/spotlight'
import { servicesKitSpotlightContent } from './services-kit-content'
import { templeKitSpotlightContent } from './temple-kit-content'
import { houseKitSpotlightContent } from './house-kit-content'

const base = { slug: 'dan', name: 'Dan', tagline: 'Alchemy' }

describe('Space Spotlight looks', () => {
  it('offers six looks to every kit theme and none to a theme without layouts', () => {
    for (const t of ['new-world', 'services', 'cyberwitch', 'designer', 'temple-kit', 'free-human', 'network-kit', 'bold', 'wildheart', 'midnight']) {
      expect(spaceLooksFor(t).map((l) => l.look)).toEqual(['stack', 'card-wall', 'story', 'calendar-first', 'shop-front', 'profile'])
    }
    for (const t of ['frequency', 'network', 'temple']) expect(spaceLooksFor(t)).toEqual([])
  })
  it('maps a theme and look to the registered layout id', () => {
    expect(spaceLayoutId('designer', 'profile')).toBe('designer-kit:profile')
    expect(spaceLayoutId('new-world', 'stack')).toBe('new-world-kit:stack')
    expect(spaceLayoutId('bold', 'stack')).toBe('bold-kit:stack')
    expect(spaceLayoutId('frequency', 'stack')).toBeNull()
    expect(asSpotlightLook('nope')).toBeNull()
  })
  it('stores a look, keeps it across a publish toggle, and clears it with null', () => {
    const a = nextSpotlightPreferences({}, { look: 'story' })
    expect(readSpaceSpotlight(a).look).toBe('story')
    expect(readSpaceSpotlight(nextSpotlightPreferences(a, { published: true })).look).toBe('story')
    expect(readSpaceSpotlight(nextSpotlightPreferences(a, { look: null })).look).toBeUndefined()
  })
})

describe('overlaySpaceOnKit', () => {
  const facts = spaceFactsFromGrid(base, { links: { items: [{ label: 'Insta', url: 'https://instagram.com/x' }] }, button: { label: 'Hi', url: 'https://example.com/hi' } })
  it('turns the owner links into doors and the button into the main call', () => {
    const c = overlaySpaceOnKit(servicesKitSpotlightContent('general', { sample: false }), facts)
    expect(c.name).toBe('Dan')
    expect(c.doors.map((d) => d.title)).toEqual(['Insta'])
    expect(c.cta).toEqual({ label: 'Hi', href: 'https://example.com/hi' })
  })
  it('without links points every kept door at this Space own pages, never off it', () => {
    const c = overlaySpaceOnKit(templeKitSpotlightContent('general', { sample: false }), spaceFactsFromGrid(base, {}))
    expect(c.doors.length).toBeGreaterThan(0)
    for (const d of c.doors) expect(d.href).toMatch(/^\/spaces\/dan\//)
    expect(c.featured.href).toMatch(/^\/spaces\/dan/)
  })
})

describe('a Space Spotlight never links to the root site (2026-11-30 audit)', () => {
  it('points the layouts fixed buttons at the Space pages, and leaves a kit sample on its own paths', async () => {
    const { spotlightPage } = await import('./space-kit-page')
    const facts = spaceFactsFromGrid(base, {})
    const c = overlaySpaceOnKit(servicesKitSpotlightContent('general', { name: 'Dan', sample: false }), facts)
    expect(spotlightPage(c, '/book')).toBe('/spaces/dan/book')
    expect(spotlightPage(c, '/services')).toBe('/spaces/dan/book')
    expect(spotlightPage(c, '/shop')).toBe('/spaces/dan/shop')
    expect(spotlightPage(c, '/membership')).toBe('/spaces/dan/memberships')
    expect(spotlightPage(servicesKitSpotlightContent('general', { name: 'Dan', sample: true }), '/book')).toBe('/book')
  })
})

describe('overlaySpaceOnKit with what the Space has', () => {
  // Jack Up the Vibe, 2026-12-09: no services, events, reviews or Circles, so every kit door but Contact opened an empty page.
  const empty = { ...spaceFactsFromGrid(base, {}), has: { book: false, events: false, reviews: false, circles: false } }
  it('drops a door to an empty page and sends the Book call to Contact', () => {
    const c = overlaySpaceOnKit(houseKitSpotlightContent('jack-up-the-vibe', { sample: false }), empty)
    expect(c.doors.map((d) => d.href)).toEqual(['/spaces/dan/contact'])
    expect(c.cta).toEqual({ label: 'Get in touch', href: '/spaces/dan/contact' })
    expect(c.featured.href).toBe('/spaces/dan/contact')
    expect(c.featured.cta).toBe('Send a message')
    expect(c.pages?.['/book']).toBe('/spaces/dan/contact')
  })
  it('keeps every door when the pages have something, and when nothing is known', () => {
    const full = { ...spaceFactsFromGrid(base, {}), has: { book: true, events: true, reviews: true, circles: true } }
    const known = overlaySpaceOnKit(houseKitSpotlightContent('jack-up-the-vibe', { sample: false }), full)
    const unknown = overlaySpaceOnKit(houseKitSpotlightContent('jack-up-the-vibe', { sample: false }), spaceFactsFromGrid(base, {}))
    expect(known.doors).toEqual(unknown.doors)
    expect(known.doors.map((d) => d.href)).toContain('/spaces/dan/events')
    expect(known.cta.href).toBe('/spaces/dan/book')
  })
})

