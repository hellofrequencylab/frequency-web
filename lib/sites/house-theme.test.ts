import { describe, expect, it } from 'vitest'
import { isReservedSlug } from '@/lib/spaces/profile-pages'
import {
  accentSegments,
  appHref,
  formatDuration,
  formatOfferingPrice,
  formatTierPrice,
  paragraphs,
  planHouseSections,
  plainText,
  siteHasContactPage,
  siteLocalHref,
  siteTakesBookings,
  SITE_BOOK_SLUG,
  splitWhoBody,
  stepNumber,
  withoutAccentMarks,
} from './house-theme'

describe('planHouseSections', () => {
  // The reference Space's Home (danieltyack, 2026-10-07): the order the theme must follow.
  const rows = [
    { id: 'r0', cells: [['editorial', 'zigzag', 'cardGrid']] },
    { id: 'r10', cells: [['features']] },
    { id: 'r7', cells: [['gallery']] },
    { id: 'r5', cells: [['offerings', 'booking']] },
    { id: 'r6', cells: [['faq']] },
    { id: 'r8', cells: [['accentBeat']] },
    { id: 'r9', cells: [['contact'], ['business']], title: 'Contact and details' },
  ]

  it('gives every known block a themed section, in page order', () => {
    expect(planHouseSections(rows)).toEqual([
      { kind: 'who', id: 'editorial' },
      { kind: 'story', id: 'zigzag', factsId: null },
      { kind: 'steps', id: 'cardGrid' },
      { kind: 'facts', id: 'features' },
      { kind: 'other', rowId: 'r7', ids: ['gallery'] },
      { kind: 'sessions', id: 'offerings' },
      { kind: 'faq', id: 'faq' },
      { kind: 'closing', ctaId: 'accentBeat', contactRowTitle: 'Contact and details' },
    ])
  })

  it('folds a Features block straight after a Zigzag into the story', () => {
    expect(planHouseSections([{ id: 'a', cells: [['zigzag', 'features']] }])).toEqual([
      { kind: 'story', id: 'zigzag', factsId: 'features' },
    ])
  })

  it('leaves a sourced Features block to its own render', () => {
    expect(planHouseSections([{ id: 'a', cells: [['zigzag', 'features']] }], (id) => id === 'features')).toEqual([
      { kind: 'story', id: 'zigzag', factsId: null },
      { kind: 'other', rowId: 'a', ids: ['features'] },
    ])
  })

  it('keeps a booking block when there are no session cards to carry it', () => {
    expect(planHouseSections([{ id: 'a', cells: [['booking']] }])).toEqual([{ kind: 'other', rowId: 'a', ids: ['booking'] }])
  })

  it('merges Memberships and Circles into one community band', () => {
    expect(planHouseSections([{ id: 'a', cells: [['circles'], ['memberships']] }])).toEqual([
      { kind: 'community', membershipsId: 'memberships' },
    ])
  })

  it('closes on contact alone, without a call to action', () => {
    expect(planHouseSections([{ id: 'a', cells: [['contact']] }])).toEqual([
      { kind: 'closing', ctaId: null, contactRowTitle: null },
    ])
  })

  it('gives the Contact form its own message section, before the closing band', () => {
    expect(planHouseSections([{ id: 'a', cells: [['contactForm']] }, { id: 'b', cells: [['accentBeat']] }])).toEqual([
      { kind: 'inquiry', id: 'contactForm' },
      { kind: 'closing', ctaId: 'accentBeat', contactRowTitle: null },
    ])
  })
})

describe('siteTakesBookings (LIVE-835)', () => {
  it('serves /book once the Space has an availability window', () => {
    expect(SITE_BOOK_SLUG).toBe('book')
    // No owner page can take the slug, so /book never shadows one.
    expect(isReservedSlug(SITE_BOOK_SLUG)).toBe(true)
    expect(siteTakesBookings({ serviceCount: 0, windowCount: 0 })).toBe(false)
    expect(siteTakesBookings({ serviceCount: 1, windowCount: 0 })).toBe(false)
    expect(siteTakesBookings({ serviceCount: 0, windowCount: 3 })).toBe(true)
  })
})

describe('siteHasContactPage', () => {
  const withForm = (extra: Record<string, unknown> = {}) => ({
    profileLayout: { rows: [{ id: 'r0', columns: 1, cells: [['about'], ['contactForm']] }], ...extra },
  })

  it('offers the Contact page once the Contact form is on the Home page', () => {
    expect(siteHasContactPage(withForm())).toBe(true)
  })

  it('offers none without the form, or with the form hidden', () => {
    expect(siteHasContactPage({ profileLayout: { rows: [{ id: 'r0', columns: 1, cells: [['contact']] }] } })).toBe(false)
    expect(siteHasContactPage(withForm({ hidden: ['contactForm'] }))).toBe(false)
    expect(siteHasContactPage(null)).toBe(false)
  })
})

describe('withoutAccentMarks', () => {
  it('drops the asterisks and keeps the words', () => {
    expect(withoutAccentMarks('Fine, but *not okay.*')).toBe('Fine, but not okay.')
    expect(withoutAccentMarks('Plain heading')).toBe('Plain heading')
  })
})

describe('text', () => {
  it('decodes stored entities and drops tags', () => {
    expect(plainText('I&#39;d gone <b>quiet</b> &amp;amp; still')).toBe("I'd gone quiet & still")
  })

  it('splits a body on double line breaks', () => {
    expect(paragraphs('One.<br><br>Two.<br/><br />Three.')).toEqual(['One.', 'Two.', 'Three.'])
  })

  it('reads an Editorial body as lead, statement rows and a closing line', () => {
    const body =
      'Maybe everything came apart.<br><br>Everything fell apart at the same time. Fine, but not okay. Feeling nothing.<br><br>If any of that lands, you&#39;re in the right place.'
    expect(splitWhoBody(body)).toEqual({
      lead: 'Maybe everything came apart.',
      signs: ['Everything fell apart at the same time.', 'Fine, but not okay.', 'Feeling nothing.'],
      closing: "If any of that lands, you're in the right place.",
    })
  })

  it('keeps a long middle paragraph whole', () => {
    const long = `${'A sentence that keeps going for quite a while, and then for some more words, and then for a few more. '.repeat(2)}`
    expect(splitWhoBody(`Lead.<br><br>${long}<br><br>End.`).signs).toEqual([long.trim()])
  })

  it('sets *marked* words as the accent', () => {
    expect(accentSegments('Fine, but *not okay.*')).toEqual([
      { text: 'Fine, but ', accent: false },
      { text: 'not okay.', accent: true },
    ])
    expect(accentSegments('Plain')).toEqual([{ text: 'Plain', accent: false }])
  })

  it('numbers steps from the card, else its place', () => {
    expect(stepNumber('3', 0)).toBe('03')
    expect(stepNumber('', 1)).toBe('02')
  })
})

describe('prices and links', () => {
  it('formats a session length', () => {
    expect(formatDuration(60)).toBe('1 hr')
    expect(formatDuration(90)).toBe('1 hr 30 min')
    expect(formatDuration(45)).toBe('45 min')
    expect(formatDuration(undefined)).toBeNull()
  })

  it('formats an offering price by its model', () => {
    expect(formatOfferingPrice({ price: 120, currency: 'USD', priceModel: 'fixed' })).toBe('$120')
    expect(formatOfferingPrice({ price: 80, priceModel: 'from' })).toBe('From $80')
    expect(formatOfferingPrice({ priceModel: 'free' })).toBe('Free')
    expect(formatOfferingPrice({ price: 50, priceModel: 'contact' })).toBeNull()
  })

  it('formats a tier price', () => {
    expect(formatTierPrice(1000, 'month')).toBe('$10 per month')
    expect(formatTierPrice(9000, 'year')).toBe('$90 per year')
    expect(formatTierPrice(0, 'month')).toBe('Free')
  })

  it('keeps links on Frequency', () => {
    expect(appHref('/spaces/x/book', 'https://frequencylocal.com')).toBe('https://frequencylocal.com/spaces/x/book')
    expect(appHref('javascript:alert(1)', 'https://frequencylocal.com')).toBeNull()
    expect(appHref('//evil.com', 'https://frequencylocal.com')).toBeNull()
  })

  // Owner ruling 2026-10-07: the website stands alone, so no link it draws sends a visitor to Frequency.
  describe('siteLocalHref', () => {
    const m = {
      origin: 'https://frequencylocal.com',
      slug: 'danieltyack',
      siteBase: '',
      pages: ['retreats'],
      contactHref: '/contact',
      bookHref: null as string | null,
      email: 'hi@example.com',
    }

    it('skips broken URL escapes while keeping valid encoded pages on the website', () => {
      expect(siteLocalHref('/spaces/%/events/retreat', m)).toBeNull()
      expect(siteLocalHref('/spaces/%ff/book', m)).toBeNull()
      expect(siteLocalHref('/spaces/danieltyack/retreats%', m)).toBeNull()
      expect(siteLocalHref('/spaces/danieltyack/%72etreats', m)).toEqual({ href: '/retreats', external: false })
    })

    it('sends Book to the Book page when the site takes bookings', () => {
      expect(siteLocalHref('/spaces/danieltyack/book', { ...m, bookHref: '/book' })).toEqual({ href: '/book', external: false })
      expect(siteLocalHref('/spaces/danieltyack/contact', { ...m, bookHref: '/book' })).toEqual({ href: '/contact', external: false })
    })

    it('turns Book and Contact into the website Contact form', () => {
      expect(siteLocalHref('/spaces/danieltyack/book', m)).toEqual({ href: '/contact', external: false })
      expect(siteLocalHref('https://frequencylocal.com/spaces/danieltyack/book', m)).toEqual({ href: '/contact', external: false })
      expect(siteLocalHref('/spaces/danieltyack/contact', m)).toEqual({ href: '/contact', external: false })
    })

    it('falls back to a mail link, else nothing, without a Contact page', () => {
      expect(siteLocalHref('/spaces/danieltyack/book', { ...m, contactHref: null })).toEqual({ href: 'mailto:hi@example.com', external: false })
      expect(siteLocalHref('/spaces/danieltyack/book', { ...m, contactHref: null, email: null })).toBeNull()
    })

    it('keeps the owner\'s ~/ spelling of an item page on the site (LIVE-3894)', () => {
      const id = '71bc5bed-89a1-4af5-89dd-d25a11098fdf'
      // An owner types ~/shop/<id>; the role blocks turn ~/ into /spaces/<slug>/ before the map reads it.
      expect(siteLocalHref(`/spaces/danieltyack/shop/${id}`, m)).toEqual({ href: `/shop/${id}`, external: false })
      expect(siteLocalHref('/spaces/danieltyack/events/reiki-level-1', m)).toEqual({ href: '/events/reiki-level-1', external: false })
      expect(siteLocalHref('/spaces/danieltyack/journal/first-light', m)).toEqual({ href: '/journal/first-light', external: false })
      expect(siteLocalHref(`/spaces/danieltyack/join/${id}`, { ...m, siteBase: '/sites/danieltyack' })).toEqual({ href: `/sites/danieltyack/join/${id}`, external: false })
      // Another Space's item page is not this site's.
      expect(siteLocalHref(`/spaces/someone-else/shop/${id}`, m)).toBeNull()
    })

    it('maps the Space root and its pages onto the site', () => {
      expect(siteLocalHref('/spaces/danieltyack', m)).toEqual({ href: '/', external: false })
      expect(siteLocalHref('/spaces/danieltyack/retreats', m)).toEqual({ href: '/retreats', external: false })
      expect(siteLocalHref('/spaces/danieltyack/retreats', { ...m, siteBase: '/sites/danieltyack' })).toEqual({ href: '/sites/danieltyack/retreats', external: false })
    })

    it('keeps a product on the site (LIVE-3882)', () => {
      const id = '541c3871-27b3-4bea-b712-be2ba7ae4374'
      expect(siteLocalHref(`/shop/${id}`, m)).toEqual({ href: `${m.siteBase}/shop/${id}`, external: false })
      expect(siteLocalHref(`https://frequencylocal.com/shop/${id}?x=1`, m)?.href).toBe(`${m.siteBase}/shop/${id}`)
    })

    it('keeps a journal piece on the site (LIVE-3883)', () => {
      expect(siteLocalHref('/journal/slow-beauty-1a2b3c4d', m)).toEqual({ href: `${m.siteBase}/journal/slow-beauty-1a2b3c4d`, external: false })
    })

    it('keeps a membership join on the site (LIVE-3880)', () => {
      const id = '00000000-0000-4000-8000-000000000001'
      expect(siteLocalHref(`/join/${id}`, m)).toEqual({ href: `${m.siteBase}/join/${id}`, external: false })
    })

    it('keeps an event on the site (LIVE-3879)', () => {
      expect(siteLocalHref('/events/reiki-level-1', m)).toEqual({ href: `${m.siteBase}/events/reiki-level-1`, external: false })
      expect(siteLocalHref('https://frequencylocal.com/events/reiki-level-1', m)?.href).toBe(`${m.siteBase}/events/reiki-level-1`)
    })

    it('drops every other Frequency link', () => {
      expect(siteLocalHref('/spaces/danieltyack/memberships', m)).toBeNull()
      expect(siteLocalHref('/spaces/someone-else/book', m)).toBeNull()
      expect(siteLocalHref('/circles/x', m)).toBeNull()
      expect(siteLocalHref('https://frequencylocal.com/feed', m)).toBeNull()
    })

    it('keeps another site, mail, phone and anchors, and refuses unsafe links', () => {
      expect(siteLocalHref('https://calendly.com/daniel', m)).toEqual({ href: 'https://calendly.com/daniel', external: true })
      expect(siteLocalHref('mailto:a@b.co', m)).toEqual({ href: 'mailto:a@b.co', external: false })
      expect(siteLocalHref('#message', m)).toEqual({ href: '#message', external: false })
      expect(siteLocalHref('javascript:alert(1)', m)).toBeNull()
      expect(siteLocalHref('//evil.com', m)).toBeNull()
    })
  })
})
