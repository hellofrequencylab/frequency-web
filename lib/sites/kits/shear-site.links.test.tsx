import { createElement as h } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { config } from '@/lib/page-editor/config'
import { WebsiteDocument } from '@/components/sites/website-document'
import { contactFormPageSlug } from '@/lib/sites/site-link-map'
import { resolveWebsiteChromeCta } from '@/lib/sites/editor/state'
import { siteLocalHref, type SiteLinkMap } from '@/lib/sites/house-theme'
import { applyKit } from './apply'
import { shearSiteKit } from './shear-site'

vi.mock('@/app/(main)/spaces/[slug]/contact-form-actions', () => ({ submitContactForm: async () => ({ ok: true, message: '' }) }))

// EVERY DOOR ON THE SHEAR KARMA SITE STAYS ON THE SITE (LIVE-3884, owner 2026-12-15). Each kit page is drawn the way the live
// site draws it (WebsiteDocument with a Space and the site's link map), and every href is read back: none may leave for
// GlossGenius, the old shearkarma.com/post pages or Frequency. The only links allowed off the site are the map (directions).

const ORIGIN = 'https://frequencylocal.com'
const kit = shearSiteKit()
const applied = applyKit({ theme: 'Shear', pages: [] } as never, kit, 'replace', (type) => config.components[type]?.defaultProps)
if (!applied.ok) throw new Error(applied.error)
// The live site publishes the kit's words as the owner's own (sample cleared), so every section draws.
const pages = applied.snapshot.pages.map((p) => ({ ...p, doc: { ...p.doc, content: p.doc.content.map((b) => ({ ...b, props: { ...b.props, sample: false } })) } }))
const formPage = contactFormPageSlug(pages)
const map = (bookHref: string | null): SiteLinkMap => ({ origin: ORIGIN, slug: 'shearkarma', siteBase: '', pages: pages.map((p) => p.slug), contactHref: null, bookHref, email: null, formHref: formPage ? `/${formPage}` : null })
const draw = (page: (typeof pages)[number], links: SiteLinkMap) => renderToStaticMarkup(
  h(WebsiteDocument as never, { doc: page.doc, theme: 'Shear', config, metadata: { space: { spaceId: 'fixture', slug: 'shearkarma' } }, live: { events: [], circles: [], offerings: [], memberships: [], chapters: [] }, links, origin: ORIGIN, title: page.label } as never),
)
const hrefs = (html: string) => [...html.matchAll(/<a\b[^>]*\shref="([^"]*)"/g)].map((m) => m[1]!.replace(/&amp;/g, '&'))
const OFF_SITE = /glossgenius\.com|shearkarma\.com\/post|frequencylocal\.com/i
const onSite = (href: string) => /^\/(?!\/)/.test(href) || href.startsWith('#') || /^(mailto|tel):/.test(href) || /^https:\/\/maps\.google\.com\//.test(href)

describe('the Shear Karma site keeps every door on the site', () => {
  it('holds a contact form on a page of its own, and a journal page', () => {
    expect(formPage).toBe('visit')
    expect(kit.pages.map((p) => p.slug)).toContain('journal')
    expect(JSON.stringify(kit)).not.toMatch(OFF_SITE)
  })

  for (const [name, bookHref, book] of [['taking bookings', '/book', '/book'], ['before it takes bookings', null, '/visit']] as const) {
    it(`draws no link off the site, ${name}`, () => {
      let booked = 0
      for (const page of pages) {
        const html = draw(page, map(bookHref))
        const all = hrefs(html)
        expect(all.length, page.slug).toBeGreaterThan(0)
        for (const href of all) {
          expect(href, `${page.slug}: ${href}`).not.toMatch(OFF_SITE)
          expect(onSite(href), `${page.slug}: ${href}`).toBe(true)
        }
        booked += all.filter((href) => href === book).length
        // Every button the kit names is drawn: a door that resolves nowhere would vanish, not leave.
        for (const label of ['Book a visit', 'Book the salon', 'Join', 'Ask to buy', 'See the packages', 'Ask about it', 'Read the journal']) {
          const named = page.doc.content.some((b) => JSON.stringify(b.props).includes(`"${label}"`))
          // A package is a BookingCard: its name is the link and its button word rides the card (LIVE-3889).
          if (named) expect(html, `${page.slug}: ${label}`).toMatch(new RegExp(`>${label}</a>|data-part="go"[^>]*>${label}</span>`))
        }
      }
      // Every service row and every Book button lands on the site's own booking door.
      expect(booked).toBeGreaterThan(30)
    })
  }

  it('draws the packages as BookingCards that open on the site, and the gift cards from the Space shop once it has them', () => {
    const page = pages.find((p) => p.slug === 'memberships')!
    const html = draw(page, map('/book'))
    expect(html.match(/<li[^>]*data-kind="package"/g)?.length).toBe(4)
    expect(html).toContain('The Journey')
    const gifts = page.doc.content.find((b) => b.type === 'RoleShop')!
    expect((gifts.props as Record<string, unknown>).live).toBe(true)
    const packs = page.doc.content.find((b) => b.type === 'RoleBooking')!
    expect((packs.props as Record<string, unknown>).packages).toBe(true)
  })

  it('takes the letter signup in the card, on every page that carries it', () => {
    for (const slug of ['home', 'journal']) {
      const html = draw(pages.find((p) => p.slug === slug)!, map('/book'))
      expect(html, slug).toContain('data-form="letter"')
      expect(html, slug).toContain('type="email"')
      expect(html, slug).toMatch(/<button[^>]*type="submit"[^>]*>Join the letter<\/button>/)
    }
    expect(draw(pages.find((p) => p.slug === 'visit')!, map('/book'))).toContain('data-form="contact"')
  })

  it('maps Book to the Book page, then the Contact page, then the page that holds the form', () => {
    const book = '/spaces/shearkarma/book'
    expect(siteLocalHref(book, map('/book'))?.href).toBe('/book')
    expect(siteLocalHref(book, map(null))?.href).toBe('/visit')
    expect(siteLocalHref(book, { ...map(null), contactHref: '/contact' })?.href).toBe('/contact')
    expect(siteLocalHref('/spaces/shearkarma/memberships', map(null))?.href).toBe('/memberships')
    expect(siteLocalHref('/spaces/shearkarma/journal', map(null))?.href).toBe('/journal')
    expect(contactFormPageSlug([{ slug: 'home', doc: { content: [{ type: 'RoleContact', props: { form: false } }] } }, { slug: 'about' }])).toBeNull()
  })

  it('sends the header Book button to the Book page, or to the form until the Space takes bookings', () => {
    expect(kit.chrome?.cta).toEqual({ label: 'Book', href: '/book' })
    expect(resolveWebsiteChromeCta(kit.chrome, null, '', map('/book'))).toEqual({ label: 'Book', href: '/book', external: false })
    expect(resolveWebsiteChromeCta(kit.chrome, null, '', map(null))).toEqual({ label: 'Book', href: '/visit', external: false })
    expect(resolveWebsiteChromeCta(kit.chrome, null, '', { bookHref: null, contactHref: null })).toBeNull()
  })
})
