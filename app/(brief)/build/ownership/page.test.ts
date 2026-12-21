import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { JSDOM } from 'jsdom'
import { buildGate } from '../_library/gate'
import { BUILD_PAGES } from '../build-pages'
import { PRIVATE_PAGES } from '@/lib/how/brief-events'
import OwnershipPage, { dynamic, metadata } from './page'

vi.mock('../_library/gate', () => ({ buildGate: vi.fn() }))
vi.mock('@/components/frequency/site/shell/private-page-tracker', () => ({ PrivatePageTracker: () => null }))

describe('The Fifth Seat library page', () => {
  it('opens the proposal only after the library checks the ownership item', async () => {
    vi.mocked(buildGate).mockResolvedValueOnce('locked')
    expect(await OwnershipPage()).toBe('locked')
    expect(buildGate).toHaveBeenCalledWith('ownership')
  })

  it('keeps the proposal short and links to all four optional calculator views', async () => {
    vi.mocked(buildGate).mockResolvedValueOnce(null)
    const html = renderToStaticMarkup(await OwnershipPage())
    const { document } = new JSDOM(html).window
    expect(document.querySelector('h1')?.textContent).toBe('The Fifth Seat')
    const brief = document.querySelector('article')!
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
    expect(dynamic).toBe('force-dynamic')
    expect(metadata.robots).toMatchObject({ index: false, follow: false })
    expect(BUILD_PAGES.filter(page => page.href === '/build/ownership')).toHaveLength(1)
    expect(PRIVATE_PAGES).toContain('/build/ownership')
  })
})
