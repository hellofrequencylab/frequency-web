import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { JSDOM } from 'jsdom'
import { getBuildViewer } from '@/lib/build-access/store'
import * as stewards from './founders/page'
import * as seatholders from './co-op/page'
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
const pages = [OwnershipPage, stewards.default, seatholders.default, governance.default]

// What a reader with every chapter sees on one of them, as plain text.
async function read(page: typeof pages[number]) {
  vi.mocked(buildGate).mockResolvedValueOnce(null)
  vi.mocked(getBuildViewer).mockResolvedValue(viewer(chapters.map(item => item.slug)))
  const { document } = new JSDOM(renderToStaticMarkup(await page())).window
  return document.querySelector('article')!.textContent!
}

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
    expect(stewards.metadata.description).not.toContain(item.summary)
  })

  it('opens the proposal only after the library checks the ownership item', async () => {
    vi.mocked(buildGate).mockResolvedValueOnce('locked')
    expect(await OwnershipPage()).toBe('locked')
    expect(buildGate).toHaveBeenCalledWith('ownership')
  })

  it('keeps the proposal short and links to all three optional calculator views', async () => {
    vi.mocked(buildGate).mockResolvedValueOnce(null)
    vi.mocked(getBuildViewer).mockResolvedValueOnce(viewer(chapters.map(item => item.slug)))
    const html = renderToStaticMarkup(await OwnershipPage())
    const { document } = new JSDOM(html).window
    expect(document.querySelector('h1')?.textContent).toBe('The Fifth Seat')
    const brief = document.querySelector('article')!
    expect(brief.querySelectorAll('.seat-nav a')).toHaveLength(4)
    expect(brief.querySelector('.seat-pdf')?.textContent).toBe('Print / Save PDF')
    expect(brief.querySelector('a[href="#numbers"]')?.textContent).toBe('Run the numbers')
    expect(brief.querySelector('#numbers a[href="#season"]')?.textContent).toBe('Close calculator')
    // Three rings: the Keeper Share is one unit, the Stewards start with 75% and the Commons holds 25%.
    expect(Array.from(brief.querySelectorAll('dt strong'), share => share.textContent))
      .toEqual(['1 unit', '75%', '25%'])
    const summary = brief.cloneNode(true) as HTMLElement
    summary.querySelector('#numbers')!.remove()
    expect(summary.textContent).toContain('Women’s Council')
    expect(summary.textContent).toContain('Keeper Share')
    expect(summary.textContent).toContain('A seat is $25 once. One person, one vote.')
    expect(summary.textContent).toContain('25% reinvested, 40% to the builders, 25% as the People’s Share and 10% to Care.')
    expect(summary.textContent).toContain('This is a proposal. The numbers are samples. California counsel and a tax adviser review everything before any money is accepted.')
    expect(summary.textContent?.trim().split(/\s+/).length).toBeLessThan(200)
    const views = document.querySelectorAll('.seat-panel')
    expect(views).toHaveLength(3)
    expect(document.querySelectorAll('.seat-panel[data-active=true]')).toHaveLength(1)
    expect(Array.from(views, view => view.querySelector('.seat-receipt strong')?.textContent))
      .toEqual(['$12,500', '25%', '$1,562.50'])
  })

  it('says the chosen model on every chapter and never the old stake', async () => {
    const texts: string[] = []
    for (const page of pages) texts.push(await read(page))
    const [, stewardsText, seatText, governanceText] = texts
    for (const text of texts) {
      // The people's ring holds 25%, not a fifth. Nobody buys in at a price set from a company value.
      expect(text).not.toMatch(/\b20\s?%|\b60\s?%|a fifth|co-op|buy-in|company value|dividend/i)
      // Every chapter says it is unreviewed, because a reader may hold only one of them.
      expect(text).toContain('California counsel and a tax adviser review everything')
    }
    expect(stewardsText).toContain('up to five open Steward seats')
    expect(stewardsText).toContain('The open seats close when they are filled or at the end of 2027.')
    expect(stewardsText).toContain('A vote is never inherited.')
    expect(seatText).toContain('$25 once, one person, one vote, whatever else you own')
    expect(seatText).toContain('The first group is the First 500.')
    expect(seatText).toContain('The Commons holds 25%')
    expect(governanceText).toContain('Seatholders elect the fifth.')
    expect(governanceText).toContain('The Keeper Share carries control and no money.')
    expect(governanceText).toContain('On a sale the people’s ring votes too, alongside the board and the Council.')
    expect(governanceText).toContain('Four phases: Seed, Commons, Well and Handoff.')
  })

  it('is registered, unindexed and rendered for each visitor, with a neutral link preview', () => {
    for (const page of [{ dynamic, metadata }, stewards, seatholders, governance]) {
      expect(page.dynamic).toBe('force-dynamic')
      expect(page.metadata.robots).toMatchObject({ index: false, follow: false })
      // The preview reaches people before the gate does, so it carries none of the chapter's words.
      expect(page.metadata.description).toBe('A private chapter in the Frequency library. Open it with your invite.')
      expect(JSON.stringify(page.metadata)).not.toMatch(/Steward|seatholder|Commons|Council|[$%]/i)
    }
    expect(BUILD_PAGES.filter(page => page.href === '/build/ownership')).toHaveLength(1)
    expect(PRIVATE_PAGES).toContain('/build/ownership')
  })
})
