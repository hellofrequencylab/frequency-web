import { createElement as h } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { config } from '@/lib/page-editor/config'
import { WebsiteDocument } from '@/components/sites/website-document'
import { validWebsiteSnapshot } from '@/lib/sites/editor/state'
import { contactFormPageSlug } from '@/lib/sites/site-link-map'
import type { SiteLinkMap } from '@/lib/sites/house-theme'
import { applyKit } from './apply'
import { CELESTIAL_KIT_INDEX, loadKit } from './registry'
import { celestialKit } from './celestial-site'

vi.mock('@/app/(main)/spaces/[slug]/contact-form-actions', () => ({ submitContactForm: async () => ({ ok: true, message: '' }) }))

// THE CELESTIAL KIT (LIVE-4341): the public theme's generic starter site. It loads by its General id, every block is a registered
// role block, it applies to a valid site, every page draws with every door on the site, and none of the private Celestial Table's
// own words (its name, town, feast names, Program line) ride along.

const ORIGIN = 'https://frequencylocal.com'
const PRIVATE_WORDS = /Celestial Table|Encinitas|Imbolc|Beltane|Lammas|Samhain|Frequency Program|Meghan|Royal Temple|moon notes|twelve feasts/i

describe('the Celestial kit', () => {
  it('loads by its General id, with the join page, and matches its index row', async () => {
    const kit = (await loadKit('celestial-general'))!
    expect(kit).not.toBeNull()
    const row = CELESTIAL_KIT_INDEX.find((k) => k.id === kit.id)!
    expect([kit.niche, kit.theme, kit.label]).toEqual([row.niche, row.theme, row.label])
    expect(kit.pages.map((p) => p.slug)).toEqual(expect.arrayContaining(['home', 'gatherings', 'evening', 'membership', 'questions', 'join']))
    expect(new Set(kit.pages.map((p) => p.slug)).size).toBe(kit.pages.length)
  })

  it('is built only from registered blocks and applies to a valid site', () => {
    const kit = celestialKit()
    for (const p of kit.pages) for (const b of p.blocks) expect(config.components[b.type], `${p.slug}: ${b.type}`).toBeTruthy()
    const r = applyKit({ theme: 'Celestial', pages: [] } as never, kit, 'replace', (type) => config.components[type]?.defaultProps)
    expect(r.ok && validWebsiteSnapshot(r.snapshot)).toBe(true)
  })

  it('carries none of the private theme’s words, no dashes and only the theme’s own photos', () => {
    const json = JSON.stringify(celestialKit())
    expect(json).not.toMatch(PRIVATE_WORDS)
    expect(json).not.toMatch(/—|\$\d/)
    for (const src of json.match(/"\/[^"]+\.(?:jpg|webp|png)"/g) ?? []) expect(src).toMatch(/^"\/sites\/celestial-table\/photos\//)
  })

  it('draws every page with every link on the site', () => {
    const applied = applyKit({ theme: 'Celestial', pages: [] } as never, celestialKit(), 'replace', (type) => config.components[type]?.defaultProps)
    if (!applied.ok) throw new Error(applied.error)
    const pages = applied.snapshot.pages.map((p) => ({ ...p, doc: { ...p.doc, content: p.doc.content.map((b) => ({ ...b, props: { ...b.props, sample: false } })) } }))
    const formPage = contactFormPageSlug(pages)
    expect(formPage).toBe('questions')
    const links: SiteLinkMap = { origin: ORIGIN, slug: 'fixture', siteBase: '', pages: pages.map((p) => p.slug), contactHref: null, bookHref: null, email: null, formHref: `/${formPage}` }
    for (const page of pages) {
      const html = renderToStaticMarkup(h(WebsiteDocument as never, { doc: page.doc, theme: 'Celestial', config, metadata: { space: { spaceId: 'fixture', slug: 'fixture' } }, live: { events: [], circles: [], offerings: [], memberships: [], chapters: [] }, links, origin: ORIGIN, title: page.label } as never))
      expect(html, page.slug).toMatch(/<h[12]/)
      for (const [, href] of html.matchAll(/<a\b[^>]*\shref="([^"]*)"/g)) expect(/^\/(?!\/)/.test(href!) || href!.startsWith('#'), `${page.slug}: ${href}`).toBe(true)
    }
  })
})
