import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { JSDOM } from 'jsdom'
import { getBuildViewer } from '@/lib/build-access/store'
import * as founders from './founders/page'
import * as members from './co-op/page'
import * as governance from './governance/page'
import { chapters } from './chapters'
import { chapterIntro } from './chapter-frame'
import { buildGate } from '../_library/gate'
import { BUILD_PAGES } from '../build-pages'
import { PRIVATE_PAGES } from '@/lib/how/brief-events'
import OwnershipPage, { dynamic, metadata } from './page'

vi.mock('@/lib/build-access/store', () => ({ getBuildViewer: vi.fn() }))
vi.mock('../_library/gate', () => ({ buildGate: vi.fn() }))
vi.mock('@/components/frequency/site/shell/private-page-tracker', () => ({ PrivatePageTracker: () => null }))

const viewer = (slugs: string[], isStaff = false) => ({
  isStaff, openable: new Set(slugs), profileId: 'viewer', library: { items: [], roles: [], categories: [] },
})
const pages = [OwnershipPage, founders.default, members.default, governance.default]

describe('The Fifth Seat library page', () => {
  it.each(chapters.map((item, index) => [item.slug, item.href, index] as const))('gates %s independently and limits navigation to granted pages', async (slug, href, index) => {
    const page = pages[index]
    vi.mocked(buildGate).mockResolvedValueOnce('locked')
    expect(await page()).toBe('locked')
    expect(buildGate).toHaveBeenLastCalledWith(slug)
    vi.mocked(buildGate).mockResolvedValueOnce(null)
    vi.mocked(getBuildViewer).mockResolvedValue(viewer([slug]))
    const { document } = new JSDOM(renderToStaticMarkup(await page())).window
    expect(document.querySelectorAll('article h1')).toHaveLength(1)
    expect(document.querySelectorAll('.seat-nav a')).toHaveLength(1)
    expect(document.querySelector('.seat-nav a[aria-current=page]')?.getAttribute('href')).toBe(href)
    expect(document.querySelector('a[download]')).toBeNull()
    expect(BUILD_PAGES.filter(page => page.href === href)).toHaveLength(1)
    expect(PRIVATE_PAGES).toContain(href)
  })

  it('keeps customized shelf copy private, even for a reader of a different chapter', async () => {
    const item = { ...chapters[1], kind: 'page' as const, image_alt: '', sort: 16, category_slug: 'governance', invite_token: '', summary: 'An internal introduction.' }
    for (const granted of [true, false]) {
      vi.mocked(getBuildViewer).mockResolvedValueOnce({
        ...viewer([granted ? item.slug : 'ownership']),
        library: { items: [item], roles: [], categories: [] },
      })
      expect(await chapterIntro(item.slug, 'Default')).toBe(granted ? item.summary : 'Default')
    }
    expect(founders.metadata.description).not.toContain(item.summary)
  })

  it('opens the proposal only after the library checks the ownership item', async () => {
    vi.mocked(buildGate).mockResolvedValueOnce('locked')
    expect(await OwnershipPage()).toBe('locked')
    expect(buildGate).toHaveBeenCalledWith('ownership')
  })

  it('keeps the proposal short and links to all four optional calculator views', async () => {
    vi.mocked(buildGate).mockResolvedValueOnce(null)
    vi.mocked(getBuildViewer).mockResolvedValueOnce(viewer(chapters.map(item => item.slug)))
    const html = renderToStaticMarkup(await OwnershipPage())
    const { document } = new JSDOM(html).window
    expect(document.querySelector('h1')?.textContent).toBe('The Fifth Seat')
    const brief = document.querySelector('article')!
    expect(brief.querySelectorAll('.seat-nav a')).toHaveLength(4)
    expect(brief.querySelector('.seat-pdf')?.textContent).toBe('Print / Save PDF')
    expect(brief.querySelector('a[href="#numbers"]')?.textContent).toBe('Run the numbers')
    expect(brief.querySelector('#numbers a[href="#pilot"]')?.textContent).toBe('Close calculator')
    expect(Array.from(brief.querySelectorAll('dt strong'), share => share.textContent))
      .toEqual(['60%', '20%', '20%'])
    const summary = brief.cloneNode(true) as HTMLElement
    summary.querySelector('#numbers')!.remove()
    expect(summary.textContent).toContain('Women’s Council')
    expect(summary.textContent).toContain('One person, one vote.')
    expect(summary.textContent).toContain('attend twice for free')
    expect(summary.textContent?.trim().split(/\s+/).length).toBeLessThan(200)
    const views = document.querySelectorAll('.seat-panel')
    expect(views).toHaveLength(4)
    expect(document.querySelectorAll('.seat-panel[data-active=true]')).toHaveLength(1)
    expect(Array.from(views, view => view.querySelector('.seat-receipt strong')?.textContent))
      .toEqual(['$6,250', '20', '60%', '$7.50'])
  })

  it('is registered, unindexed and rendered for each visitor', () => {
    for (const page of [{ dynamic, metadata }, founders, members, governance]) {
      expect(page.dynamic).toBe('force-dynamic')
      expect(page.metadata.robots).toMatchObject({ index: false, follow: false })
    }
    expect(BUILD_PAGES.filter(page => page.href === '/build/ownership')).toHaveLength(1)
    expect(PRIVATE_PAGES).toContain('/build/ownership')
  })
})
