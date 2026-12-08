import { describe, expect, it } from 'vitest'
import { travelKit } from './kits/travel-variants'
import { siteSkinCss } from '@/components/sites/site-skin-css'
import { publishedWebsiteSnapshot, validWebsiteSnapshot } from '@/lib/sites/editor/state'
import { applyKit } from './kits/apply'
import { travelChromeOf, travelMenu } from './travel-chrome'

const doc = (slug: string) => ({ content: travelKit().pages.find((p) => p.slug === slug)!.blocks.map((b) => ({ type: b.type, props: b.props ?? {} })) })

describe('the Travel site chrome', () => {
  it('lays the header over the photo on the pages the export does', () => {
    // ui_kits/site/blocks.js TV.page: a full or trip hero, or a page head with a photo.
    const over = travelKit().pages.filter((p) => travelChromeOf(doc(p.slug)).over).map((p) => p.slug)
    expect(over).toEqual(['home', 'trips', 'trip', 'about', 'book-a-call', 'field-notes', 'gallery', 'gift', 'alumni', 'ask'])
    expect(travelChromeOf(doc('post')).over).toBe(false)
    expect(travelChromeOf(doc('not-found')).over).toBe(false)
    expect(travelChromeOf({ content: [{ type: 'TravelHero', props: { variant: 'split' } }] }).over).toBe(false)
    expect(travelChromeOf({ content: [{ type: 'TravelPageHead', props: { variant: 'photo', image: '' } }] }).over).toBe(false)
    expect(travelChromeOf(null)).toEqual({ over: false, letterLink: false })
  })
  it('points the footer at the letter band on a page that has one', () => {
    const linked = travelKit().pages.filter((p) => travelChromeOf(doc(p.slug)).letterLink).map((p) => p.slug)
    expect(linked).toEqual(['home', 'trips', 'field-notes', 'post'])
  })
  it('lists the five pages of the export and makes Book a call the button', () => {
    const pages = travelKit().pages
    const links = [{ href: '/', label: 'Home' }, ...pages.filter((p) => p.slug !== 'home').map((p) => ({ href: `/${p.slug}`, label: p.label }))]
    const { nav, call } = travelMenu(links, '/', { label: 'Book', href: '/book' })
    expect(nav.map((l) => l.label)).toEqual(['Trips', 'About', 'Field notes', 'Gallery', 'Contact'])
    expect(call).toEqual({ label: 'Book a call', href: '/book-a-call' })
  })
  it('marks the page being read, and Trips on the trip page, Field notes on a note', () => {
    const links = (current: string) => travelKit().pages.map((p) => ({ href: p.slug === 'home' ? '/' : `/${p.slug}`, label: p.label, current: p.slug === current }))
    const lit = (current: string) => travelMenu(links(current), '/', null).nav.filter((l) => l.current).map((l) => l.label)
    expect(lit('about')).toEqual(['About'])
    expect(lit('trip')).toEqual(['Trips'])
    expect(lit('post')).toEqual(['Field notes'])
    expect(lit('home')).toEqual([])
  })
  it('keeps the site\'s own button when there is no Book a call page, under a site base too', () => {
    const { nav, call } = travelMenu([{ href: '/sites/longtable', label: 'Home' }, { href: '/sites/longtable/trips', label: 'Trips' }, { href: '/sites/longtable/trip', label: 'The trip' }], '/sites/longtable', { label: 'Book', href: '/sites/longtable/book' })
    expect(nav.map((l) => l.label)).toEqual(['Trips'])
    expect(call).toEqual({ label: 'Book', href: '/sites/longtable/book' })
    expect(travelMenu([], '/', null)).toEqual({ nav: [], call: null })
  })
  it('gives the public site the kit sheet plus the rules that survive the section wrappers', () => {
    const css = siteSkinCss('travel')
    expect(css).toContain('[data-house-theme="travel"][data-house-site] .mw-page{padding-bottom:0}')
    expect(css).toContain('[data-house-theme="travel"] .tv-page{color:var(--tv-text-body)}')
    expect(css).toContain('.site-doc-section:has(.tv-bookbar){position:sticky')
    expect(css).toContain('--tv-photo-scrim')
  })
  it('is released (LIVE-3245): a published Travel site is served to a Space that wears the theme, and only to it', () => {
    const r = applyKit({ theme: 'Travel', pages: [] } as never, travelKit(), 'replace')
    if (!r.ok) throw new Error(r.error)
    expect(validWebsiteSnapshot(r.snapshot)).toBe(true)
    expect(r.snapshot.theme).toBe('Travel')
    expect(publishedWebsiteSnapshot({ websiteEditor: { draft: r.snapshot, published: r.snapshot }, siteStyle: { theme: 'travel' } })?.theme).toBe('Travel')
    expect(publishedWebsiteSnapshot({ websiteEditor: { draft: r.snapshot, published: r.snapshot }, siteStyle: { theme: 'new-world' } })).toBeNull()
  })
})
