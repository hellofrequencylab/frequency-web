import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  articleSchema,
  housingListingSchema,
  podcastSchema,
  practiceSchema,
  breadcrumbSchema,
  eventSchema,
  organizationSchema,
  websiteSchema,
  circleListSchema,
  circleSchema,
  eventListSchema,
  cityEventListSchema,
  eventsListingSchema,
  faqSchema,
  courseSchema,
  personSchema,
  spaceSchema,
  productSchema,
  spaceOfferingsSchema,
  parseOpeningHours,
} from './jsonld'
import { SITE_URL, SITE_NAME, SITE_OG_IMAGE } from './site'
import type { PublicEvent, PublicCircle } from './discover'

// ── Helpers ───────────────────────────────────────────────────────────────────

// `time_zone` is an EventSchemaEnrichment field rather than a PublicEvent one (the public RPCs do
// not return it yet), so the helper accepts it alongside the row — see the SCAN-207 block below.
function makeEvent(
  overrides: Partial<PublicEvent> & { time_zone?: string | null; cover_url?: string | null } = {},
): PublicEvent & { time_zone?: string | null; cover_url?: string | null } {
  return {
    id: 'evt-1',
    slug: 'test-event',
    title: 'Test Event',
    description: 'A test event',
    starts_at: '2026-07-01T18:00:00Z',
    ends_at: '2026-07-01T21:00:00Z',
    city: 'San Diego',
    circle_id: 'circle-1',
    circle_name: 'North County Circle',
    price_cents: null,
    ...overrides,
  }
}

function makeCircle(overrides: Partial<PublicCircle> = {}): PublicCircle {
  return {
    id: 'circle-1',
    slug: 'north-county',
    name: 'North County Circle',
    about: 'A local circle',
    type: 'interest',
    member_count: 42,
    status: 'active',
    city: 'San Diego',
    channel_name: null,
    channel_slug: null,
    ...overrides,
  }
}

// ── breadcrumbSchema ──────────────────────────────────────────────────────────

describe('breadcrumbSchema', () => {
  it('returns a BreadcrumbList with correct @context and @type', () => {
    const result = breadcrumbSchema([{ name: 'Home', path: '/' }])
    expect(result['@context']).toBe('https://schema.org')
    expect(result['@type']).toBe('BreadcrumbList')
  })

  it('assigns 1-based positions', () => {
    const result = breadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'Discover', path: '/discover' },
      { name: 'Events', path: '/discover/events' },
    ])
    expect(result.itemListElement).toHaveLength(3)
    expect(result.itemListElement[0].position).toBe(1)
    expect(result.itemListElement[1].position).toBe(2)
    expect(result.itemListElement[2].position).toBe(3)
  })

  it('each item has ListItem type, name, and absolute item URL', () => {
    const result = breadcrumbSchema([{ name: 'Discover', path: '/discover' }])
    const item = result.itemListElement[1]
    expect(item['@type']).toBe('ListItem')
    expect(item.name).toBe('Discover')
    expect(item.item).toBe(`${SITE_URL}/discover`)
  })

  it('starts at Home when the caller passes only the current page, and never doubles Home', () => {
    const only = breadcrumbSchema([{ name: 'Discover', path: '/discover' }])
    expect(only.itemListElement.map((i) => i.name)).toEqual(['Home', 'Discover'])
    expect(only.itemListElement[0].item).toBe(`${SITE_URL}/`)
    const full = breadcrumbSchema([{ name: 'Home', path: '/' }, { name: 'Discover', path: '/discover' }])
    expect(full.itemListElement).toHaveLength(2)
  })

  it('handles a path that already starts with /', () => {
    const result = breadcrumbSchema([{ name: 'X', path: '/foo/bar' }])
    expect(result.itemListElement[1].item).toBe(`${SITE_URL}/foo/bar`)
  })

  it('handles an empty list', () => {
    const result = breadcrumbSchema([])
    expect(result.itemListElement).toHaveLength(0)
  })
})

// ── eventSchema ───────────────────────────────────────────────────────────────

describe('eventSchema', () => {
  it('returns an Event with correct @context and @type', () => {
    const result = eventSchema(makeEvent())
    expect(result['@context']).toBe('https://schema.org')
    expect(result['@type']).toBe('Event')
  })

  it('maps required fields from the event', () => {
    const event = makeEvent()
    const result = eventSchema(event)
    expect(result.name).toBe(event.title)
    // 🔴 THIS ASSERTION USED TO READ `toBe(event.starts_at)`, AND THAT WAS THE BUG IT PINNED.
    // `events.starts_at` stores the WALL CLOCK as UTC parts, so publishing it raw tells Google the
    // local time is a UTC instant. Measured on production 2026-08-25: a 6:30pm Pacific event was
    // published as `2026-08-27T18:30:00Z`, which every consumer reads as 11:30am (SCAN-207). The
    // correct form keeps the wall clock and carries the zone's offset at that instant.
    expect(result.startDate).toBe('2026-07-01T18:00:00-07:00')
    expect(result.eventStatus).toBe('https://schema.org/EventScheduled')
    expect(result.eventAttendanceMode).toBe('https://schema.org/OfflineEventAttendanceMode')
    expect(result.isAccessibleForFree).toBe(true)
  })

  it('marks a free event free with a $0 offer', () => {
    const result = eventSchema(makeEvent({ price_cents: null }))
    expect(result.isAccessibleForFree).toBe(true)
    expect(result.offers).toMatchObject({ '@type': 'Offer', price: '0.00', priceCurrency: 'USD' })
  })

  it('maps a ticketed event to a priced offer and not-free', () => {
    const result = eventSchema(makeEvent({ price_cents: 2500 }))
    expect(result.isAccessibleForFree).toBe(false)
    expect(result.offers).toMatchObject({ '@type': 'Offer', price: '25.00', priceCurrency: 'USD' })
  })

  // Pricing authority (meta-scan): a TICKETED event carries its price on its active tiers, so
  // events.price_cents stays null for them. Reading only that column published
  // isAccessibleForFree: true for every tier-priced event — a wrong rich result and a
  // structured-data mismatch against the page, which shows the real price.
  it('prices a tier-priced event from the tier authority, not the null price_cents column', () => {
    const result = eventSchema({ ...makeEvent({ price_cents: null }), ticket_from_cents: 2500 })
    expect(result.isAccessibleForFree).toBe(false)
    expect(result.offers).toMatchObject({ price: '25.00' })
  })

  it('treats a tiered event whose tiers are all free as free', () => {
    // The three-state contract: an explicit null means "tiered and free" and must NOT fall
    // through to price_cents. A plain `??` here would republish the stale column.
    const result = eventSchema({ ...makeEvent({ price_cents: 9900 }), ticket_from_cents: null })
    expect(result.isAccessibleForFree).toBe(true)
    expect(result.offers).toMatchObject({ price: '0.00' })
  })

  it('falls back to price_cents when no tier data is supplied', () => {
    // undefined = "caller supplied no tiers" — the untiered path stays exactly as it was.
    const result = eventSchema(makeEvent({ price_cents: 1500 }))
    expect(result.isAccessibleForFree).toBe(false)
    expect(result.offers).toMatchObject({ price: '15.00' })
  })

  // ── Currency (meta-scan 10.18) ──────────────────────────────────────────────
  // `priceCurrency` was the literal 'USD' for every event on earth, while `events.currency` has
  // been a real per-event column (text, DEFAULT 'usd') the whole time — read elsewhere by
  // lib/commerce/ticket-projection. A price published in the wrong denomination is worse than no
  // price: it is a specific, confident, wrong number in the rich result.
  it('denominates the offer in the event currency, upper-cased', () => {
    const result = eventSchema({ ...makeEvent({ price_cents: 2500 }), currency: 'eur' })
    expect(result.offers).toMatchObject({ price: '25.00', priceCurrency: 'EUR' })
  })

  it('falls back to USD on the column default, not on a hardcode', () => {
    // Absent and explicit-null both mean "the column default", which IS 'usd'. The distinction
    // from the old behaviour is that a supplied currency now wins — pinned by the case above.
    expect(eventSchema(makeEvent()).offers!.priceCurrency).toBe('USD')
    expect(eventSchema({ ...makeEvent(), currency: null }).offers!.priceCurrency).toBe('USD')
  })

  it('upper-cases an already-upper-case currency without mangling it', () => {
    expect(eventSchema({ ...makeEvent(), currency: 'GBP' }).offers!.priceCurrency).toBe('GBP')
  })

  // ── Availability (meta-scan 10.18) ──────────────────────────────────────────
  // The only outright page-vs-schema CONTRADICTION the fan-out found: the page rendered "Sold
  // out." / the full-capacity waitlist CTA while the structured data on the same response said
  // InStock. `availability` reflected only is_cancelled and never capacity.
  it('reports SoldOut when the caller says the event is sold out', () => {
    const result = eventSchema({ ...makeEvent({ price_cents: 2500 }), is_sold_out: true })
    expect(result.offers!.availability).toBe('https://schema.org/SoldOut')
  })

  it('reports InStock when the caller positively says seats remain', () => {
    const result = eventSchema({ ...makeEvent({ price_cents: 2500 }), is_sold_out: false })
    expect(result.offers!.availability).toBe('https://schema.org/InStock')
  })

  it('leaves availability on the cancellation rule when capacity is unknown', () => {
    // THREE-STATE, as with ticket_from_cents: `undefined` means the caller could not determine
    // this. It must read exactly as it did before the field existed, or every caller that cannot
    // see capacity silently starts publishing "seats available" as a fact.
    expect(eventSchema(makeEvent()).offers!.availability).toBe('https://schema.org/InStock')
    expect(eventSchema({ ...makeEvent(), is_cancelled: true }).offers!.availability).toBe(
      'https://schema.org/SoldOut',
    )
  })

  // ── The Offer itself (EVT-PRICE-HONESTY) ────────────────────────────────────
  // OWN-074, measured on production: a live $55 tickets-mode event whose host has no Connect
  // account. Unbuyable to everyone, signed in or out, and still publishing a priced Offer to every
  // search and answer engine -- the copy of the number that travels furthest from the page.
  it('publishes NO offer at all when the caller says nobody can be paid', () => {
    const result = eventSchema({ ...makeEvent({ price_cents: 5500 }), payouts_ready: false })
    expect(result.offers).toBeUndefined()
    // `isAccessibleForFree` is a claim about the same money and is equally false, so it goes too.
    expect('isAccessibleForFree' in result).toBe(false)
    // Everything that is still TRUE about the event survives: it is happening, at a time, in a place.
    expect(result.name).toBe(makeEvent().title)
    expect(result.startDate).toBeTruthy()
    expect(result.eventStatus).toBe('https://schema.org/EventScheduled')
  })

  it('does NOT reach for SoldOut instead, which is a different false claim', () => {
    // There are seats. There is no way to pay for them. Saying "sold out" is not the honest
    // substitute for saying nothing, and it would contradict a page showing open capacity.
    const json = JSON.stringify(eventSchema({ ...makeEvent({ price_cents: 5500 }), payouts_ready: false }))
    expect(json).not.toContain('SoldOut')
    expect(json).not.toContain('5500')
    expect(json).not.toContain('55.00')
  })

  it('publishes the offer as before when the payee IS ready', () => {
    const result = eventSchema({ ...makeEvent({ price_cents: 5500 }), payouts_ready: true })
    expect(result.offers).toMatchObject({ price: '55.00', availability: 'https://schema.org/InStock' })
  })

  it('leaves the offer untouched when the caller could not determine it', () => {
    // THREE-STATE, as with ticket_from_cents and is_sold_out: `undefined` must read exactly as it
    // did before the field existed, or a caller that cannot answer silently strips every price.
    expect(eventSchema(makeEvent({ price_cents: 5500 })).offers).toMatchObject({ price: '55.00' })
    expect(eventSchema({ ...makeEvent({ price_cents: 5500 }), payouts_ready: null }).offers).toMatchObject({
      price: '55.00',
    })
  })

  it('keeps a cancelled event SoldOut even when seats are free', () => {
    // is_cancelled wins: a cancelled event is not buyable regardless of capacity.
    const result = eventSchema({ ...makeEvent(), is_cancelled: true, is_sold_out: false })
    expect(result.offers!.availability).toBe('https://schema.org/SoldOut')
    expect(result.eventStatus).toBe('https://schema.org/EventCancelled')
  })

  it('includes endDate when ends_at is provided', () => {
    const result = eventSchema(makeEvent({ ends_at: '2026-07-01T21:00:00Z' }))
    expect(result).toHaveProperty('endDate', '2026-07-01T21:00:00-07:00')
  })

  it('omits endDate when ends_at is null', () => {
    const result = eventSchema(makeEvent({ ends_at: null }))
    expect(result).not.toHaveProperty('endDate')
  })

  it('uses city-level location when city is provided', () => {
    const result = eventSchema(makeEvent({ city: 'Oceanside' }))
    const loc = result.location as Record<string, unknown>
    expect(loc['@type']).toBe('Place')
    expect(loc.name).toBe('Oceanside')
    expect(loc.address).toMatchObject({
      '@type': 'PostalAddress',
      addressLocality: 'Oceanside',
    })
  })

  it('uses generic location placeholder when city, region and country are all null (privacy contract)', () => {
    const result = eventSchema(makeEvent({ city: null }))
    const loc = result.location as Record<string, unknown>
    expect(loc['@type']).toBe('Place')
    // Must NOT expose precise location; name is a generic placeholder
    expect(loc.name).toMatch(/member/i)
    expect(loc).not.toHaveProperty('address')
  })

  it('still emits a PostalAddress from region when city is null (SCAN-790)', () => {
    const result = eventSchema({ ...makeEvent({ city: null }), region: 'CA' })
    const loc = result.location as Record<string, unknown>
    expect(loc.name).toBe('CA')
    expect(loc.address).toMatchObject({ '@type': 'PostalAddress', addressRegion: 'CA' })
    expect(loc.address).not.toHaveProperty('addressLocality')
    expect(loc.address).not.toHaveProperty('streetAddress')
  })

  it('defaults to a scheduled, offline (in-person) event with no enrichment', () => {
    const result = eventSchema(makeEvent())
    expect(result.eventStatus).toBe('https://schema.org/EventScheduled')
    expect(result.eventAttendanceMode).toBe('https://schema.org/OfflineEventAttendanceMode')
  })

  it('maps an online event to a VirtualLocation + OnlineEventAttendanceMode', () => {
    const result = eventSchema({ ...makeEvent({ slug: 'live-sit' }), attendance_mode: 'online' })
    expect(result.eventAttendanceMode).toBe('https://schema.org/OnlineEventAttendanceMode')
    const loc = result.location as Record<string, unknown>
    expect(loc['@type']).toBe('VirtualLocation')
    // The VirtualLocation url is the PUBLIC event page, never the members-only join link.
    expect(loc.url).toBe(`${SITE_URL}/events/live-sit`)
  })

  it('maps a hybrid event to both a Place and a VirtualLocation + MixedEventAttendanceMode', () => {
    const result = eventSchema({
      ...makeEvent({ city: 'Encinitas' }),
      attendance_mode: 'hybrid',
    })
    expect(result.eventAttendanceMode).toBe('https://schema.org/MixedEventAttendanceMode')
    const locs = result.location as Array<Record<string, unknown>>
    expect(Array.isArray(locs)).toBe(true)
    expect(locs.map((l) => l['@type'])).toEqual(['Place', 'VirtualLocation'])
  })

  it('marks a cancelled event EventCancelled with a SoldOut offer', () => {
    const result = eventSchema({ ...makeEvent(), is_cancelled: true })
    expect(result.eventStatus).toBe('https://schema.org/EventCancelled')
    expect(result.offers).toMatchObject({ availability: 'https://schema.org/SoldOut' })
  })

  it('adds city-level region and country to the address when provided (no street/venue)', () => {
    const result = eventSchema({
      ...makeEvent({ city: 'San Marcos' }),
      region: 'CA',
      country: 'US',
    })
    const address = (result.location as Record<string, unknown>).address as Record<string, unknown>
    expect(address).toMatchObject({
      addressLocality: 'San Marcos',
      addressRegion: 'CA',
      addressCountry: 'US',
    })
    // Privacy contract: never a precise street address.
    expect(address).not.toHaveProperty('streetAddress')
  })

  it('generates the canonical event URL from slug', () => {
    const result = eventSchema(makeEvent({ slug: 'summer-meetup' }))
    expect(result.url).toBe(`${SITE_URL}/events/summer-meetup`)
  })

  it('includes organizer when circle_name is provided', () => {
    const result = eventSchema(makeEvent({ circle_name: 'Surf Club' }))
    expect(result).toHaveProperty('organizer')
    expect((result as Record<string, unknown>).organizer).toMatchObject({
      '@type': 'Organization',
      name: 'Surf Club',
    })
  })

  it('links the circle organizer to the public circle page the event page links (SCAN-791)', () => {
    const result = eventSchema(makeEvent({ circle_name: 'Surf Club', circle_id: 'c-1' }))
    expect((result as Record<string, unknown>).organizer).toMatchObject({
      url: `${SITE_URL}/discover/circles/c-1`,
    })
  })

  it('omits organizer when circle_name is null', () => {
    const result = eventSchema(makeEvent({ circle_name: null }))
    expect(result).not.toHaveProperty('organizer')
  })

  it('names the host Person as organizer and performer when no Circle or Space is named (SCAN-1563)', () => {
    const r = eventSchema({ ...makeEvent({ circle_name: null }), host_person: { name: 'Tara G', handle: 'tarag' } }) as Record<string, unknown>
    const person = { '@type': 'Person', name: 'Tara G', url: `${SITE_URL}/discover/events/organizer/tarag` }
    expect(r.organizer).toEqual(person)
    expect(r.performer).toEqual(person)
  })

  it('names the host Person without a url when the organizer page is not listed (SCAN-1563)', () => {
    const r = eventSchema({ ...makeEvent({ circle_name: null }), host_person: { name: 'Tara G', handle: null } }) as Record<string, unknown>
    expect(r.organizer).toEqual({ '@type': 'Person', name: 'Tara G' })
  })

  it('keeps the Circle as organizer and the host Person as performer (SCAN-1563)', () => {
    const r = eventSchema({ ...makeEvent({ circle_name: 'Surf Club' }), host_person: { name: 'Tara G' } }) as Record<string, unknown>
    expect(r.organizer).toMatchObject({ '@type': 'Organization', name: 'Surf Club' })
    expect(r.performer).toEqual({ '@type': 'Person', name: 'Tara G' })
  })

  it('names an unclaimed listing\'s organizer_name when nothing else is known (SCAN-1566)', () => {
    const r = eventSchema({ ...makeEvent({ circle_name: null }), organizer_name: '  Daybreaker San Diego ' }) as Record<string, unknown>
    expect(r.organizer).toEqual({ '@type': 'Organization', name: 'Daybreaker San Diego' })
    expect(r).not.toHaveProperty('performer')
  })

  it('keeps Circle, Space and person ahead of organizer_name (SCAN-1566)', () => {
    const base = { ...makeEvent({ circle_name: null }), organizer_name: 'Listed Name' }
    expect((eventSchema({ ...base, host_person: { name: 'Tara G' } }) as Record<string, unknown>).organizer).toEqual({ '@type': 'Person', name: 'Tara G' })
    expect((eventSchema({ ...base, host_space: { slug: 's', name: 'Space' } }) as Record<string, unknown>).organizer).toMatchObject({ name: 'Space' })
    expect((eventSchema({ ...base, organizer_name: '   ' }) as Record<string, unknown>)).not.toHaveProperty('organizer')
  })

  it('emits no performer when no person host is known', () => {
    expect(eventSchema(makeEvent())).not.toHaveProperty('performer')
  })

  it('fills CA / US for a founding California town with no region or country (SCAN-1563)', () => {
    const address = (eventSchema(makeEvent({ city: 'Encinitas' })).location as Record<string, unknown>).address
    expect(address).toEqual({ '@type': 'PostalAddress', addressLocality: 'Encinitas', addressRegion: 'CA', addressCountry: 'US' })
  })

  it('invents no region or country for a town it does not know (SCAN-1563)', () => {
    const address = (eventSchema(makeEvent({ city: 'Portland' })).location as Record<string, unknown>).address
    expect(address).toEqual({ '@type': 'PostalAddress', addressLocality: 'Portland' })
  })

  it('publishes a visible venue-name line as the Place name, never a streetAddress (SCAN-1563)', () => {
    const loc = eventSchema({ ...makeEvent({ city: 'Encinitas' }), hide_address: false, venue: { location: 'Encinitas Viewpoint Park' } })
      .location as Record<string, unknown>
    expect(loc.name).toBe('Encinitas Viewpoint Park')
    expect(loc.address).not.toHaveProperty('streetAddress')
  })

  it('includes description when provided', () => {
    const result = eventSchema(makeEvent({ description: 'Fun times' }))
    expect(result).toHaveProperty('description', 'Fun times')
  })

  it('omits description when null', () => {
    const result = eventSchema(makeEvent({ description: null }))
    expect(result).not.toHaveProperty('description')
  })
})

// ── organizationSchema / websiteSchema ────────────────────────────────────────

describe('organizationSchema', () => {
  it('returns schema.org Organization with site name and URL', () => {
    const result = organizationSchema()
    expect(result['@context']).toBe('https://schema.org')
    expect(result['@type']).toBe('Organization')
    expect(result.name).toBe(SITE_NAME)
    expect(result.url).toBe(SITE_URL)
  })

  it('includes a logo URL and contact email', () => {
    const result = organizationSchema()
    expect(result.logo).toContain('/icons/icon-512.png')
    expect(result.email).toMatch(/@/)
  })

  it('carries the legal name, a support contact point and the domain as an alternate name', () => {
    const result = organizationSchema()
    expect(result.legalName).toBe('Frequency Labs Holdings')
    expect(result.alternateName).toBe('frequencylocal.com')
    expect(result.contactPoint).toMatchObject({ '@type': 'ContactPoint', email: 'hello@frequencylocal.com' })
  })

  it('omits sameAs and foundingLocation when no options are passed (backward compatible)', () => {
    const result = organizationSchema()
    expect(result).not.toHaveProperty('sameAs')
    expect(result).not.toHaveProperty('foundingLocation')
  })

  it('emits sameAs only for the non-empty profiles provided', () => {
    const result = organizationSchema({ sameAs: ['https://instagram.com/frequency', ''] })
    expect(result.sameAs).toEqual(['https://instagram.com/frequency'])
  })

  it('omits sameAs when the provided list is empty after filtering', () => {
    const result = organizationSchema({ sameAs: ['', ''] })
    expect(result).not.toHaveProperty('sameAs')
  })

  it('emits a city-level foundingLocation Place (no street address)', () => {
    const result = organizationSchema({ foundingLocation: 'North County San Diego' })
    expect(result.foundingLocation).toEqual({
      '@type': 'Place',
      name: 'North County San Diego',
      address: { '@type': 'PostalAddress', addressLocality: 'North County San Diego', addressRegion: 'CA', addressCountry: 'US' },
    })
    // Privacy contract: the founding location is never a precise street address.
    const place = result.foundingLocation as { address: Record<string, unknown> }
    expect(place.address).not.toHaveProperty('streetAddress')
  })

  it('omits foundingLocation when it is null', () => {
    const result = organizationSchema({ foundingLocation: null })
    expect(result).not.toHaveProperty('foundingLocation')
  })
})

describe('websiteSchema', () => {
  it('returns schema.org WebSite with site name and URL', () => {
    const result = websiteSchema()
    expect(result['@context']).toBe('https://schema.org')
    expect(result['@type']).toBe('WebSite')
    expect(result.name).toBe(SITE_NAME)
    expect(result.url).toBe(SITE_URL)
  })
})

// ── circleListSchema ──────────────────────────────────────────────────────────

describe('circleListSchema', () => {
  it('returns an ItemList with numberOfItems and positioned entries', () => {
    const circles = [makeCircle({ id: 'c1', slug: 'north', name: 'North' }), makeCircle({ id: 'c2', slug: 'south', name: 'South' })]
    const result = circleListSchema(circles, 'All Circles')
    expect(result['@type']).toBe('ItemList')
    expect(result.numberOfItems).toBe(2)
    expect(result.itemListElement[0].position).toBe(1)
    expect(result.itemListElement[1].position).toBe(2)
    // The SLUG, not the uuid (LIVE-182): this is the URL the sitemap advertises and the detail
    // page canonicals to, and an ItemList that names a different one contradicts both.
    expect(result.itemListElement[0].url).toBe(`${SITE_URL}/discover/circles/north`)
    expect(result.itemListElement[1].url).toBe(`${SITE_URL}/discover/circles/south`)
    expect(result.itemListElement[0].name).toBe('North')
  })
})

// ── circleSchema ──────────────────────────────────────────────────────────────

describe('circleSchema', () => {
  it('keys the url on the SLUG, which is the canonical public key (LIVE-182)', () => {
    const result = circleSchema({ id: 'c1', slug: 'north-county', name: 'North Circle' })
    expect(result['@type']).toBe('Organization')
    expect(result.name).toBe('North Circle')
    expect(result.url).toBe(`${SITE_URL}/discover/circles/north-county`)
  })

  it('falls back to the id when a caller holds no slug, rather than emitting no node', () => {
    // Every production caller passes a PublicCircle, which carries a NOT NULL slug. The fallback
    // exists so a partial caller still produces a valid Organization rather than a broken url.
    expect(circleSchema({ id: 'c1', name: 'North Circle' }).url).toBe(`${SITE_URL}/discover/circles/c1`)
    expect(circleSchema({ id: 'c1', slug: null, name: 'North Circle' }).url).toBe(`${SITE_URL}/discover/circles/c1`)
  })

  it('omits description + location when absent, includes them (city-level) when present', () => {
    const bare = circleSchema({ id: 'c2', name: 'Bare' })
    expect('description' in bare).toBe(false)
    expect('location' in bare).toBe(false)

    const full = circleSchema({ id: 'c3', name: 'Full', about: 'We walk Sundays.', city: 'Austin' })
    expect(full.description).toBe('We walk Sundays.')
    // City-level only — never a precise venue.
    expect(full.location).toEqual({
      '@type': 'Place',
      address: { '@type': 'PostalAddress', addressLocality: 'Austin' },
    })
  })
})

// ── cityEventListSchema (LIVE-807) ──
describe('cityEventListSchema', () => {
  const base = { id: 'e1', slug: 'sunrise-sit', title: 'Sunrise sit', starts_at: '2026-12-02T07:00:00', ends_at: null, city: 'Encinitas' }
  it('nests a full Event node with a city-level Place for each located event, and skips city-less ones', () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- a minimal PublicEvent fixture
    const list = cityEventListSchema([base, { ...base, id: 'e2', slug: 'online', city: null }] as any, 'Upcoming events in Encinitas')
    expect(list['@type']).toBe('ItemList')
    expect(list.numberOfItems).toBe(1)
    const item = list.itemListElement[0].item as Record<string, unknown>
    expect(item['@type']).toBe('Event')
    expect(item['@context']).toBeUndefined()
    expect(item.url).toMatch(/\/events\/sunrise-sit$/)
    expect(JSON.stringify(item.location)).toContain('Encinitas')
  })
})

// ── eventListSchema ───────────────────────────────────────────────────────────

describe('eventListSchema', () => {
  it('returns an ItemList keyed by event slug, pointing at the CANONICAL /events page', () => {
    const events = [makeEvent({ slug: 'evt-a', title: 'A' }), makeEvent({ slug: 'evt-b', title: 'B' })]
    const result = eventListSchema(events, 'Upcoming Events')
    expect(result.numberOfItems).toBe(2)
    // /discover/events/<slug> canonicalizes to /events/<slug>; the ItemList must cite the canonical.
    expect(result.itemListElement[0].url).toBe(`${SITE_URL}/events/evt-a`)
    expect(result.itemListElement[1].name).toBe('B')
  })
})

// ── eventsListingSchema ─────────────────────────────────────────────────────────

describe('eventsListingSchema', () => {
  const rows = [
    { slug: 'evt-a', title: 'Sunrise Sit', starts_at: '2026-08-01T15:00:00Z', is_cancelled: false },
    { slug: 'evt-b', title: 'Beach Cleanup', starts_at: '2026-08-02T16:00:00Z', is_cancelled: true },
  ]

  it('returns an ItemList with numberOfItems and positioned entries', () => {
    const result = eventsListingSchema(rows, 'Upcoming events')
    expect(result['@context']).toBe('https://schema.org')
    expect(result['@type']).toBe('ItemList')
    expect(result.name).toBe('Upcoming events')
    expect(result.numberOfItems).toBe(2)
    expect(result.itemListElement[0].position).toBe(1)
    expect(result.itemListElement[1].position).toBe(2)
  })

  it('is the SUMMARY form: a ListItem with the canonical /events/<slug> url and the name, no nested Event (SCAN-664)', () => {
    const first = eventsListingSchema(rows, 'x').itemListElement[0] as Record<string, unknown>
    expect(first['@type']).toBe('ListItem')
    expect(first.url).toBe(`${SITE_URL}/events/evt-a`)
    expect(first.name).toBe('Sunrise Sit')
    // A nested Event with no location and no image is an invalid Event item, one per listed event.
    expect(first).not.toHaveProperty('item')
  })

  it('never emits a venue location (ADR-186 privacy: url + name only)', () => {
    const first = eventsListingSchema(rows, 'x').itemListElement[0] as Record<string, unknown>
    expect(first).not.toHaveProperty('location')
    expect(first).not.toHaveProperty('address')
  })

  it('handles an empty list', () => {
    const result = eventsListingSchema([], 'x')
    expect(result.numberOfItems).toBe(0)
    expect(result.itemListElement).toHaveLength(0)
  })
})

// ── personSchema ──────────────────────────────────────────────────────────────

describe('personSchema', () => {
  it('returns a Person with name and absolute url', () => {
    const result = personSchema({ name: 'Ada Lovelace', path: '/discover/events/organizer/ada' })
    expect(result['@context']).toBe('https://schema.org')
    expect(result['@type']).toBe('Person')
    expect(result.name).toBe('Ada Lovelace')
    expect(result.url).toBe(`${SITE_URL}/discover/events/organizer/ada`)
  })

  it('event image leads with the public cover when there is one, and is the site card alone otherwise (SCAN-660)', () => {
    const withCover = eventSchema(makeEvent({ cover_url: 'https://cdn.example/event-media/covers/a.jpg' }))
    expect(withCover.image).toEqual(['https://cdn.example/event-media/covers/a.jpg', expect.stringContaining('/opengraph-image.jpg')])
    const bare = eventSchema(makeEvent({ cover_url: null }))
    expect(bare.image).toEqual([expect.stringContaining('/opengraph-image.jpg')])
  })

  it('includes image when an avatar is provided', () => {
    const result = personSchema({ name: 'Ada', path: '/x', image: 'https://cdn/a.png' })
    expect(result).toHaveProperty('image', 'https://cdn/a.png')
  })

  it('omits image when avatar is null', () => {
    const result = personSchema({ name: 'Ada', path: '/x', image: null })
    expect(result).not.toHaveProperty('image')
  })
})

// ── spaceSchema ───────────────────────────────────────────────────────────────

describe('spaceSchema', () => {
  it('maps a business to a LocalBusiness', () => {
    const result = spaceSchema({ slug: 'river-yoga', type: 'business', name: 'River Yoga' })
    expect(result['@type']).toBe('LocalBusiness')
    expect(result.name).toBe('River Yoga')
    expect(result.url).toBe(`${SITE_URL}/spaces/river-yoga`)
  })

  it('publishes a root-relative kit logo as an absolute URL (SCAN-1300)', () => {
    const result = spaceSchema({ slug: 'mindless', type: 'business', name: 'Mindless', logoUrl: '/sites/mindless/avatar.png' })
    expect(result.image[0]).toBe(`${SITE_URL}/sites/mindless/avatar.png`)
    const remote = spaceSchema({ slug: 'r', type: 'business', name: 'R', logoUrl: 'https://cdn.example.com/l.png' })
    expect(remote.image[0]).toBe('https://cdn.example.com/l.png')
  })

  it('maps a nonprofit (and any unknown / host type) to Organization', () => {
    // After the ADR-552 collapse the two public types are business -> LocalBusiness and nonprofit ->
    // Organization; the hidden `root` host and any unknown value also fall back to Organization.
    expect(spaceSchema({ slug: 's', type: 'nonprofit', name: 'N' })['@type']).toBe('Organization')
    expect(spaceSchema({ slug: 's', type: 'root', name: 'N' })['@type']).toBe('Organization')
    expect(spaceSchema({ slug: 's', type: 'mystery', name: 'N' })['@type']).toBe('Organization')
  })

  // ⚠️ THESE TWO TESTS HAVE PINNED A DEAD URL TWICE, WHICH IS THE WHOLE LESSON. They first
  // asserted the PER-SPACE card in the middle of the array — dead, because that card lives under
  // app/(main)/ and Next serves it at `/spaces/<slug>/opengraph-image-tt3pwa`. Corrected on
  // 2026-09-07 to the ROOT card, written `${SITE_URL}/opengraph-image` — also dead, because the
  // root card is a STATIC file and its URL carries `.jpg`; the extensionless path falls through
  // to the home page as 200 text/html. Both corrections looked right and neither was checked
  // against anything real.
  //
  // So they now pin SITE_OG_IMAGE, the single constant, and the `resolves to a file on disk`
  // block below is what actually holds the line: a URL is only correct if something answers it.
  // A literal here can be wrong twice; a file either exists or it does not.
  it('leads image with the operator logo, then the site image', () => {
    const result = spaceSchema({ slug: 'sp', type: 'business', name: 'N', logoUrl: 'https://cdn/l.png' })
    expect(result.image).toEqual(['https://cdn/l.png', SITE_OG_IMAGE])
  })

  it('falls back to the site image when no logo, and includes tagline as description', () => {
    const result = spaceSchema({ slug: 'sp', type: 'business', name: 'N', tagline: 'Move well, locally.' })
    expect(result.image).toEqual([SITE_OG_IMAGE])
    expect(result).toHaveProperty('description', 'Move well, locally.')
  })

  it('omits description when there is no tagline', () => {
    const result = spaceSchema({ slug: 'sp', type: 'business', name: 'N' })
    expect(result).not.toHaveProperty('description')
  })
})

// ── faqSchema ─────────────────────────────────────────────────────────────────

describe('faqSchema', () => {
  it('returns a FAQPage with Question + Answer pairs', () => {
    const result = faqSchema([{ q: 'What is Frequency?', a: 'A community platform.' }])
    expect(result['@type']).toBe('FAQPage')
    expect(result.mainEntity).toHaveLength(1)
    const q = result.mainEntity[0]
    expect(q['@type']).toBe('Question')
    expect(q.name).toBe('What is Frequency?')
    expect(q.acceptedAnswer).toMatchObject({ '@type': 'Answer', text: 'A community platform.' })
  })
})

// ── courseSchema ──────────────────────────────────────────────────────────────

describe('courseSchema', () => {
  it('emits a Course with the Frequency provider, a free Offer and an online instance', () => {
    const r = courseSchema({
      name: 'The Business of Community 101',
      description: 'A free four-week course.',
      path: '/courses/business-of-community',
      image: '/brand/frequency/photos/gathering-03.jpg',
      free: true,
      schedule: { duration: 'PT1H', repeatFrequency: 'Weekly', repeatCount: 4 },
      sameAs: '/discover/journeys/the-business-of-community-101',
    })
    expect(r).toMatchObject({
      '@type': 'Course',
      url: `${SITE_URL}/courses/business-of-community`,
      provider: { '@type': 'Organization', '@id': `${SITE_URL}/#organization`, name: SITE_NAME },
      offers: { '@type': 'Offer', category: 'Free', price: '0' },
      isAccessibleForFree: true,
      hasCourseInstance: {
        '@type': 'CourseInstance',
        courseMode: 'Online',
        courseSchedule: { '@type': 'Schedule', duration: 'PT1H', repeatFrequency: 'Weekly', repeatCount: 4 },
      },
      image: [`${SITE_URL}/brand/frequency/photos/gathering-03.jpg`],
      sameAs: `${SITE_URL}/discover/journeys/the-business-of-community-101`,
    })
  })

  it('emits no Offer for a course that is not free', () => {
    const r = courseSchema({ name: 'N', description: 'D', path: '/courses/x' }) as Record<string, unknown>
    expect(r).not.toHaveProperty('offers')
    expect(r.isAccessibleForFree).toBe(false)
  })
})

describe('spaceSchema enrichment (@id + optional LocalBusiness fields)', () => {
  const base = { slug: 'acme', type: 'business', name: 'Acme Studio' }

  it('carries a stable @id equal to the url', () => {
    const r = spaceSchema(base) as Record<string, unknown>
    expect(r['@id']).toBe(r.url)
  })

  it('emits sameAs / address / geo / openingHours / priceRange only when provided, dropping empties', () => {
    const r = spaceSchema({
      ...base,
      sameAs: ['https://instagram.com/acme', '', null],
      address: { addressLocality: 'Austin', addressRegion: 'TX', streetAddress: '' },
      geo: { latitude: 30.26, longitude: -97.74 },
      openingHours: ['Mo-Fr 09:00-17:00', ' '],
      priceRange: '$$',
    }) as Record<string, unknown>
    expect(r.sameAs).toEqual(['https://instagram.com/acme'])
    expect(r.address).toMatchObject({ '@type': 'PostalAddress', addressLocality: 'Austin', addressRegion: 'TX' })
    expect(r.address).not.toHaveProperty('streetAddress')
    expect(r.geo).toMatchObject({ '@type': 'GeoCoordinates', latitude: 30.26 })
    expect(r.openingHours).toEqual(['Mo-Fr 09:00-17:00'])
    expect(r.priceRange).toBe('$$')
  })

  it('emits aggregateRating only when reviewCount > 0 (never a zero/null rating)', () => {
    expect(
      (spaceSchema({ ...base, aggregateRating: { ratingValue: 4.8, reviewCount: 12 } }) as Record<string, unknown>)
        .aggregateRating,
    ).toMatchObject({ '@type': 'AggregateRating', ratingValue: 4.8, reviewCount: 12 })
    expect(spaceSchema({ ...base, aggregateRating: { ratingValue: 0, reviewCount: 0 } })).not.toHaveProperty(
      'aggregateRating',
    )
  })

  it('stays backward-compatible for the base call and omits an all-empty address', () => {
    const r = spaceSchema(base) as Record<string, unknown>
    expect(r).not.toHaveProperty('address')
    expect(r).not.toHaveProperty('sameAs')
    expect(spaceSchema({ ...base, address: { streetAddress: '', addressLocality: null } })).not.toHaveProperty('address')
  })
})

// ── productSchema (optional price) ──────────────────────────────────────────────

describe('productSchema', () => {
  it('emits an Offer with a price when priceCents is given', () => {
    const r = productSchema({ title: 'Tote', priceCents: 2500, path: '/store/tote' }) as Record<string, unknown>
    expect(r['@type']).toBe('Product')
    expect(r.offers).toMatchObject({ '@type': 'Offer', price: '25.00', priceCurrency: 'USD' })
  })

  it('omits the Offer entirely when there is no price (never a bogus $0)', () => {
    const r = productSchema({ title: 'Consult', path: '/store/consult' }) as Record<string, unknown>
    expect(r['@type']).toBe('Product')
    expect(r).not.toHaveProperty('offers')
  })

  it('carries a Collective plan Offer for /pricing, priced from the catalog (ADR-1709, LIVE-760)', async () => {
    const { allOfferings } = await import('./pricing/pricing-grid')
    const { defaultPricingInput } = await import('./pricing/pricing-page')
    const input = defaultPricingInput()
    const offers = allOfferings(input)
      // The Offer is the price the checkout charges. For Collective that is the $99 Founding price,
      // held open under the $149 list after the beta cutover (ADR-1760), never the struck anchor.
      .filter((o) => o.monthlyCents > 0)
      .map((o) =>
        productSchema({ title: `Frequency ${o.label}`, priceCents: o.monthlyCents, billingPeriodCode: 'MON', path: '/pricing' }),
      ) as Record<string, unknown>[]
    const collective = offers.find((n) => n.name === 'Frequency Collective')
    expect(collective).toBeTruthy()
    expect(collective!.offers).toMatchObject({
      '@type': 'Offer',
      price: (input.catalog.collective_base.month.foundingCents / 100).toFixed(2),
    })
    expect(input.catalog.collective_base.month.foundingCents).toBeLessThan(input.catalog.collective_base.month.listCents)
  })
})

// ── spaceOfferingsSchema (ItemList of Products) ─────────────────────────────────

describe('spaceOfferingsSchema', () => {
  const listName = 'River Yoga offerings'

  it('builds an ItemList of Product nodes deep-linking to the offerings anchor', () => {
    const r = spaceOfferingsSchema(
      [{ title: 'Drop-in class', price: 20, currency: 'USD', priceModel: 'fixed' }],
      { slug: 'river-yoga', sellerName: 'River Yoga', listName },
    ) as Record<string, unknown>
    expect(r['@type']).toBe('ItemList')
    expect(r.numberOfItems).toBe(1)
    const first = (r.itemListElement as Record<string, unknown>[])[0]
    expect(first['@type']).toBe('ListItem')
    expect(first.position).toBe(1)
    const product = first.item as Record<string, unknown>
    expect(product['@type']).toBe('Product')
    expect(product.name).toBe('Drop-in class')
    // Nested Product carries no redundant @context (the parent ItemList holds it).
    expect(product).not.toHaveProperty('@context')
    expect(product.url).toBe(`${SITE_URL}/spaces/river-yoga#offerings`)
    expect((product.offers as Record<string, unknown>).price).toBe('20.00')
  })

  it("emits a 'free' offering as a $0 Offer and a 'contact' / priceless offering as a Service (SCAN-792)", () => {
    const items = spaceOfferingsSchema(
      [
        { title: 'Community class', priceModel: 'free' },
        { title: 'Private coaching', priceModel: 'contact', blurb: 'One on one.' },
        { title: 'Workshop' },
      ],
      { slug: 's', sellerName: 'River Yoga', listName },
    ).itemListElement as Record<string, unknown>[]
    const free = items[0].item as Record<string, unknown>
    expect(free['@type']).toBe('Product')
    expect((free.offers as Record<string, unknown>).price).toBe('0.00')
    // An unpriced offering is never a Product with no Offer: Google reports that as an invalid item.
    expect(items[1].item).toMatchObject({
      '@type': 'Service',
      name: 'Private coaching',
      description: 'One on one.',
      provider: { '@type': 'Organization', name: 'River Yoga' },
      url: `${SITE_URL}/spaces/s#offerings`,
    })
    expect(items[1].item).not.toHaveProperty('offers')
    expect((items[2].item as Record<string, unknown>)['@type']).toBe('Service')
    for (const it of items) {
      const node = it.item as Record<string, unknown>
      if (node['@type'] === 'Product') expect(node.offers ?? node.review ?? node.aggregateRating).toBeTruthy()
    }
  })
})

// ── parseOpeningHours (free text → schema.org) ──────────────────────────────────

describe('parseOpeningHours', () => {
  it('parses a bare-number weekday range as business hours', () => {
    expect(parseOpeningHours('Mon-Fri 9-5')).toEqual(['Mo-Fr 09:00-17:00'])
  })

  it('parses meridiem and "to" formats', () => {
    expect(parseOpeningHours('Monday 9:00 AM - 5:00 PM')).toEqual(['Mo 09:00-17:00'])
    expect(parseOpeningHours('Sat 10am to 2pm')).toEqual(['Sa 10:00-14:00'])
  })

  it('handles day-group shorthands and multi-line input', () => {
    expect(parseOpeningHours('Weekdays 8-6\nSaturday 9-1')).toEqual(['Mo-Fr 08:00-18:00', 'Sa 09:00-13:00'])
  })

  it('drops lines it cannot parse rather than emit invalid schema', () => {
    expect(parseOpeningHours('Mon-Fri 9-5\nClosed Sundays\nBy appointment')).toEqual(['Mo-Fr 09:00-17:00'])
    expect(parseOpeningHours('')).toEqual([])
    expect(parseOpeningHours(null)).toEqual([])
  })
})

// ── SCAN-207 · the published event time ───────────────────────────────────────────────────────
// `events.starts_at` stores the WALL CLOCK as UTC parts (lib/time/zone.ts). Publishing it raw told
// every search and answer engine that the local time was a UTC instant — seven or eight hours early
// in North America. Measured on production 2026-08-25, before the fix: five upcoming public events,
// all of them wrong; e.g. `breathe-connect-expand-2026-08-27` starts 6:30pm Pacific and its Event
// node said `2026-08-27T18:30:00Z`, which reads as 11:30am.
//
// This is the SEO twin of SCAN-101, where the same convention read as an instant closed the guest
// RSVP door before lunch. Both now go through lib/time/zone; neither hand-rolls a comparison.
describe('SCAN-207 · Event startDate carries the event zone, not a bare Z', () => {
  it('publishes the wall clock with the zone offset, and it resolves to the true instant', () => {
    const r = eventSchema(makeEvent({ starts_at: '2026-08-27T18:30:00Z', time_zone: 'America/Los_Angeles' }))
    expect(r.startDate).toBe('2026-08-27T18:30:00-07:00')
    // The load-bearing assertion: parsed, it IS the moment the event happens (01:30Z the next day),
    // and NOT the moment the raw string used to claim.
    expect(new Date(r.startDate).toISOString()).toBe('2026-08-28T01:30:00.000Z')
    expect(new Date(r.startDate).toISOString()).not.toBe('2026-08-27T18:30:00.000Z')
  })

  it('reads the offset AT THE EVENT, so winter and summer differ', () => {
    // Using "today's" offset would be wrong for half the year in any DST zone.
    const summer = eventSchema(makeEvent({ starts_at: '2026-07-04T19:00:00Z', time_zone: 'America/Los_Angeles' }))
    const winter = eventSchema(makeEvent({ starts_at: '2026-12-24T19:00:00Z', time_zone: 'America/Los_Angeles' }))
    expect(summer.startDate).toBe('2026-07-04T19:00:00-07:00')
    expect(winter.startDate).toBe('2026-12-24T19:00:00-08:00')
  })

  it('honours a non-Pacific zone rather than assuming the community one', () => {
    const r = eventSchema(makeEvent({ starts_at: '2026-08-27T18:30:00Z', time_zone: 'America/New_York' }))
    expect(r.startDate).toBe('2026-08-27T18:30:00-04:00')
  })

  it('falls back to the community zone when the zone is absent or unknown', () => {
    // The /discover pages read events through public_events / public_event_by_slug, and those RPCs
    // do not return time_zone yet, so they arrive here without one. Falling back the way resolveZone
    // does is correct for every event on the platform today (production 2026-08-25: 61 of 61 are
    // America/Los_Angeles) and is the same direction the rest of the codebase fails in.
    for (const tz of [undefined, null, 'Not/AZone']) {
      const r = eventSchema(makeEvent({ starts_at: '2026-08-27T18:30:00Z', time_zone: tz as string | null }))
      expect(r.startDate, `zone=${String(tz)}`).toBe('2026-08-27T18:30:00-07:00')
    }
  })

  it('publishes no offers.validFrom: the event start is not the sale-open moment (SCAN-789)', () => {
    // Offer.validFrom means "tickets go on sale at"; the builder has no sale-open instant, so it
    // says nothing rather than claiming the sale opens when the doors do.
    const r = eventSchema(makeEvent({ starts_at: '2026-08-27T18:30:00Z', time_zone: 'America/Los_Angeles' }))
    expect((r.offers as Record<string, unknown>).validFrom).toBeUndefined()
  })

  it('degrades to the raw stored value on a malformed timestamp rather than dropping the field', () => {
    // Google requires startDate. A row we cannot convert should still publish something.
    const r = eventSchema(makeEvent({ starts_at: 'not-a-date', time_zone: 'America/Los_Angeles' }))
    expect(r.startDate).toBe('not-a-date')
  })

})


// ── articleSchema · the two fields the help centre shipped without (LIVE-183) ────────────────────
//
// All 57 help articles emitted an Article node with no `image` and no `datePublished`. The builder
// could always carry both -- nothing passed them -- so what is locked here is the CONSEQUENCE at
// the boundary: given a published date and an image, the node has to carry them in the shape
// Google reads, and given neither it must omit the keys rather than emit empty ones.
describe('articleSchema — image + datePublished (LIVE-183)', () => {
  const base = { title: 'How to join a Circle', description: 'Find a local group.', path: '/help/getting-started/join-a-circle' }

  it('emits a WebPage or AboutPage that carries its own @id instead of an Article (SCAN-802)', () => {
    const page = articleSchema({ ...base, path: '/', type: 'WebPage' }) as Record<string, unknown>
    expect(page['@type']).toBe('WebPage')
    expect(page['@id']).toBe(`${SITE_URL}/`)
    expect(page).not.toHaveProperty('mainEntityOfPage')
    const about = articleSchema({ ...base, path: '/about', type: 'AboutPage' }) as Record<string, unknown>
    expect(about['@type']).toBe('AboutPage')
    // The default is still an Article pointing at the page it is the main entity of.
    const article = articleSchema(base) as Record<string, unknown>
    expect(article['@type']).toBe('Article')
    expect(article.mainEntityOfPage).toEqual({ '@type': 'WebPage', '@id': `${SITE_URL}${base.path}` })
  })

  it('emits datePublished and dateModified when both are given', () => {
    const node = articleSchema({ ...base, published: '2026-05-31', updated: '2026-06-16' }) as Record<string, unknown>
    expect(node.datePublished).toBe('2026-05-31')
    expect(node.dateModified).toBe('2026-06-16')
  })

  it('absolutises a root-relative image and leaves an absolute one alone', () => {
    // The exact value the help article page passes when no operator cover is set.
    const relative = articleSchema({ ...base, image: '/images/hero.jpg' }) as Record<string, unknown>
    expect(relative.image).toEqual([`${SITE_URL}/images/hero.jpg`])

    const absolute = articleSchema({ ...base, image: 'https://cdn.example/cover.jpg' }) as Record<string, unknown>
    expect(absolute.image).toEqual(['https://cdn.example/cover.jpg'])
  })

  it('omits the keys entirely when nothing is passed — never an empty image or a null date', () => {
    const node = articleSchema(base) as Record<string, unknown>
    expect('image' in node).toBe(false)
    expect('datePublished' in node).toBe(false)
    expect('dateModified' in node).toBe(false)
    // The positive control: the node is otherwise complete, so the absences above mean "omitted",
    // not "the builder returned nothing useful".
    expect(node.headline).toBe(base.title)
    expect(node.url).toBe(`${SITE_URL}${base.path}`)
  })
})

// ── LIVE-205 ────────────────────────────────────────────────────────────────────────────────
//
// A metadata image route whose parent path contains a ROUTE GROUP is served by Next at a
// hash-suffixed URL (`getMetadataRouteSuffix` hashes the parent path). Both per-entity cards sit
// under app/(main)/, so `/events/<slug>/opengraph-image` and `/spaces/<slug>/opengraph-image` are
// 404s — proven by reading the built artifact, which carries `opengraph-image-lyffkg` and
// `opengraph-image-tt3pwa`.
//
// This guard measures the CONSEQUENCE rather than the shape: no schema node may name a
// per-entity OG card by a path this repo wrote itself, whatever the entity. Hardcoding the hash
// would satisfy a naive "does it look right" check and still rot, because the suffix is derived
// from the parent path and moves whenever a route group does. The share cards are unaffected —
// those pages leave openGraph.images unset so Next injects the suffixed URL itself.
describe('LIVE-205 — no schema node hand-writes a per-entity OG card URL', () => {
  const PER_ENTITY_CARD = /\/(events|spaces|listings|people|journeys|circles|practices|partners)\/[^"'\s]+\/(opengraph|twitter)-image/

  it('eventSchema names no per-event card', () => {
    const json = JSON.stringify(
      eventSchema({
        id: 'e1',
        slug: 'a-real-event',
        title: 'An event',
        starts_at: '2027-01-01T18:00:00Z',
        time_zone: 'UTC',
      } as Parameters<typeof eventSchema>[0]),
    )
    expect(json, 'a hand-written per-event OG path is a 404 in live structured data').not.toMatch(
      PER_ENTITY_CARD,
    )
    // POSITIVE CONTROL: the node still carries the site card, so this is not passing by
    // emptiness. It pins SITE_OG_IMAGE rather than the substring '/opengraph-image', which the
    // broken extensionless URL also contained — the control was passing on the defect.
    expect(json).toContain(SITE_OG_IMAGE)
  })

  it('spaceSchema names no per-Space card, with or without an operator logo', () => {
    for (const logoUrl of [undefined, 'https://cdn.example.com/logo.png']) {
      const json = JSON.stringify(
        spaceSchema({ slug: 'a-real-space', name: 'A Space', logoUrl } as Parameters<
          typeof spaceSchema
        >[0]),
      )
      expect(json, `per-Space OG path leaked (logoUrl=${String(logoUrl)})`).not.toMatch(
        PER_ENTITY_CARD,
      )
      expect(json).toContain(SITE_OG_IMAGE)
    }
  })

  it('the guard would actually catch a regression', () => {
    // The detector must fire on the exact strings that were live until 2026-09-07.
    expect(`https://x.test/events/some-slug/opengraph-image`).toMatch(PER_ENTITY_CARD)
    expect(`https://x.test/spaces/some-slug/opengraph-image`).toMatch(PER_ENTITY_CARD)
    // …and must NOT fire on the root card, which is a static file at a path with no route group.
    expect(`https://x.test/opengraph-image`).not.toMatch(PER_ENTITY_CARD)
  })
})

// ── LIVE-205, second half: a self-origin image URL is only correct if something answers it ─────
//
// 🔴 THE FIRST FIX FOR LIVE-205 REPLACED A DEAD URL WITH A DEAD URL, and every gate stayed green.
// The per-entity cards were dead because a route group hashes them; the root card was then named
// as `${SITE_URL}/opengraph-image`, which is dead because `app/opengraph-image.jpg` is a STATIC
// metadata file and Next serves it WITH its extension. Measured on production 2026-09-07:
//
//   /opengraph-image      -> 200  text/html    x-matched-path: /        (the home page)
//   /opengraph-image.jpg  -> 200  image/jpeg   84,049 bytes             (this file, byte for byte)
//
// Neither shape 404s. Both answer 200, which is why a link check, a build, a lint and 14,000 tests
// all passed over them: structured data was advertising an HTML document as an image, and the only
// thing that separates the two is content-type — or, offline, whether a file exists at all.
//
// So this block asserts the CONSEQUENCE and nothing about the spelling: take every image URL a
// schema builder emits on our OWN origin, and require that a real file sits at that path under
// `app/` or `public/`. A metadata ROUTE (`opengraph-image.tsx`) has no such file, so the route-group
// shape fails here too — this arm subsumes the shape guard above rather than repeating it.
describe('LIVE-205 — every self-origin schema image resolves to a file on disk', () => {
  /** Every string under an image-bearing key, at any depth. */
  function imageUrls(node: unknown): string[] {
    const out: string[] = []
    const KEYS = new Set(['image', 'images', 'logo', 'thumbnailUrl', 'contentUrl', 'primaryImageOfPage'])
    const walk = (v: unknown, underImageKey: boolean) => {
      if (typeof v === 'string') {
        if (underImageKey) out.push(v)
        return
      }
      if (Array.isArray(v)) {
        for (const x of v) walk(x, underImageKey)
        return
      }
      if (v && typeof v === 'object') {
        for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
          walk(x, underImageKey || KEYS.has(k))
        }
      }
    }
    walk(node, false)
    return out
  }

  /** Self-origin only: a CDN or operator-uploaded URL is not ours to verify. */
  const ours = (url: string) => url.startsWith(`${SITE_URL}/`)

  /** Next serves `app/<p>` for a static metadata file and `public/<p>` for everything else. */
  function resolvesOnDisk(url: string): boolean {
    const path = new URL(url).pathname
    return existsSync(join('app', path)) || existsSync(join('public', path))
  }

  // One node per builder that can emit an image. Fixtures are deliberately MINIMAL — the point is
  // the fallback path each takes when the entity supplies no image of its own, which is precisely
  // when the site card gets named.
  const NODES: [string, unknown][] = [
    ['organizationSchema', organizationSchema()],
    ['websiteSchema', websiteSchema()],
    [
      'eventSchema',
      eventSchema({
        id: 'e1',
        slug: 'a-real-event',
        title: 'An event',
        starts_at: '2027-01-01T18:00:00Z',
        time_zone: 'UTC',
      } as Parameters<typeof eventSchema>[0]),
    ],
    ['spaceSchema (no logo)', spaceSchema({ slug: 'sp', type: 'business', name: 'N' })],
    [
      'spaceSchema (operator logo)',
      spaceSchema({ slug: 'sp', type: 'business', name: 'N', logoUrl: 'https://cdn.example.com/l.png' }),
    ],
    ['personSchema', personSchema({ name: 'A Member', path: '/spotlight/a-member' })],
    ['practiceSchema', practiceSchema({ id: 'p1', title: 'A practice' })],
    ['productSchema', productSchema({ title: 'A product', path: '/store/a-product' })],
    ['housingListingSchema', housingListingSchema({ title: 'A room', path: '/housing/h1' })],
    ['podcastSchema', podcastSchema({ title: 'A show', path: '/spaces/sp/podcasts/a-show' })],
    [
      'articleSchema',
      articleSchema({ title: 'T', description: 'D', path: '/help/x/y', image: '/images/hero.jpg' }),
    ],
  ]

  it.each(NODES)('%s emits only image URLs that exist on disk', (_name, node) => {
    const mine = imageUrls(node).filter(ours)
    for (const url of mine) {
      expect(
        resolvesOnDisk(url),
        `${url} is on our origin but no file backs it — a schema image that answers with HTML ` +
          `(or 404s) is worse than none, because nothing reports it`,
      ).toBe(true)
    }
  })

  it('at least one builder actually emits a self-origin image, so the sweep is not vacuous', () => {
    const total = NODES.flatMap(([, n]) => imageUrls(n).filter(ours))
    expect(total.length).toBeGreaterThan(0)
    expect(total).toContain(SITE_OG_IMAGE)
  })

  // POSITIVE CONTROLS: the two URLs that were live, and would both pass any 200-based check.
  it('would reject both of the URLs this row has already shipped', () => {
    expect(resolvesOnDisk(`${SITE_URL}/opengraph-image`), 'the extensionless static file').toBe(false)
    expect(
      resolvesOnDisk(`${SITE_URL}/events/a-real-event/opengraph-image`),
      'the route-group-hashed per-entity card',
    ).toBe(false)
    // …and accepts the two that are real.
    expect(resolvesOnDisk(SITE_OG_IMAGE)).toBe(true)
    expect(resolvesOnDisk(`${SITE_URL}/images/hero.jpg`)).toBe(true)
  })
})

// ── LIVE-205, third half: the sitemap advertised the same non-images ───────────────────────────
//
// `app/sitemap.ts` carried `images: [`${SITE_URL}/events/<slug>/opengraph-image`]` on every event
// and the same shape on every Space — the identical defect, in a file the first fix never opened,
// and one that ships those URLs to Google directly rather than through a schema node. They are
// removed rather than repointed: naming the one shared site card on every URL would be spam, and
// carrying each entity's real cover needs the reader to project `cover_image_path` (LIVE-207).
describe('LIVE-205 — the sitemap names no metadata-route image', () => {
  it('emits no per-entity opengraph-image URL', () => {
    const src = readFileSync('app/sitemap.ts', 'utf8')
    const code = src
      .split('\n')
      .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
      .join('\n')
    expect(code, 'an image sitemap entry that resolves to HTML is worse than none').not.toMatch(
      /images:\s*\[[^\]]*opengraph-image/,
    )
  })
})
