import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { JSDOM } from 'jsdom'
import AppCatalogPage, { dynamic, metadata } from '@/app/(marketing)/build/app-catalog/page'
import { getBuildViewer } from '@/lib/build-access/store'
import { buildGate } from '@/app/(brief)/build/_library/gate'
import { BUILD_PAGES } from '@/app/(brief)/build/build-pages'
import { PRIVATE_PAGES } from '@/lib/how/brief-events'

vi.mock('@/lib/build-access/store', () => ({ getBuildViewer: vi.fn() }))
vi.mock('@/app/(brief)/build/_library/gate', () => ({ buildGate: vi.fn() }))
vi.mock('@/components/frequency/site/shell/private-page-tracker', () => ({ PrivatePageTracker: () => null }))

describe('App Catalog private planning preview', () => {
  it('returns the gate before rendering any calculator', async () => {
    vi.mocked(buildGate).mockResolvedValueOnce('locked')
    expect(await AppCatalogPage()).toBe('locked')
    expect(buildGate).toHaveBeenCalledWith('app-catalog', { bare: true })
    expect(getBuildViewer).not.toHaveBeenCalled()
    expect(dynamic).toBe('force-dynamic')
    expect(metadata.robots).toMatchObject({ index: false })
    expect(BUILD_PAGES.some((p) => p.href === '/build/app-catalog')).toBe(true)
    expect(PRIVATE_PAGES).toContain('/build/app-catalog')
  })
  it('returns to Build for people without access to the app library',async()=>{
    vi.mocked(buildGate).mockResolvedValueOnce(null)
    vi.mocked(getBuildViewer).mockResolvedValueOnce({
      profileId:'test',isStaff:false,openable:new Set(['app-catalog']),
      library:{categories:[],items:[],roles:[]},
    })
    const { document }=new JSDOM(renderToStaticMarkup(await AppCatalogPage())).window
    expect(document.querySelector('a[href="/build/apps"]')).toBeNull()
    expect(document.querySelector('.pc-about')).toBeNull()
    expect(document.querySelector('a[href="/build"]')).toBeTruthy()
  })
  it('renders the full calculator only after approval', async () => {
    vi.mocked(buildGate).mockResolvedValueOnce(null)
    vi.mocked(getBuildViewer).mockResolvedValueOnce({
      profileId: 'tester', isStaff: false, openable: new Set(['apps','app-catalog']),
      library: {categories:[],items:[],roles:[]},
    })
    const { document } = new JSDOM(renderToStaticMarkup(await AppCatalogPage())).window
    expect(document.querySelector('a[href="/build/apps"]')).toBeTruthy()
    expect(document.querySelectorAll('.pc-cards .pc-about')).toHaveLength(27)
    expect(document.querySelector('.pc-about[href="/build/apps#about/calendar"]')).toBeTruthy()
    expect(document.querySelector('.pb-rail input')?.getAttribute('value')).toBe('99')
    const markers = [...document.querySelectorAll('.pb-markers button')]
    expect(markers.map(b => b.textContent)).toEqual(['Yearly $40.83/mo', 'Yearly $61.67/mo', 'Yearly $82.50/mo'])
    expect(document.querySelector('.pb-markers .is-budget')?.textContent).toBe('Yearly $82.50/mo')
    expect(markers[2].getAttribute('aria-label')).toContain('$990 upfront')
    expect(document.querySelector('.pb-saving')?.textContent).toBe('Save $198 a year')
    expect(document.querySelector('.pb-terms p')?.textContent).toContain('$990 upfront for a year')
    expect(document.querySelectorAll('.pb-groups section')).toHaveLength(6)
    expect(document.querySelectorAll('.pb-extra')).toHaveLength(2)
    expect(document.querySelector('output')?.textContent).toContain('$99')
    expect(document.body.textContent).not.toContain('Beta')
    expect(document.body.textContent).not.toContain('$175')
    expect(document.body.textContent).toContain('Pay yearly and get 12 months for the price of 10.')
    expect(document.body.textContent).toContain('from $476 a month with three locations')
    expect(document.body.textContent).toContain('Included with Collective, for up to 10 partner Spaces.')
    expect(document.querySelectorAll('.pc-cards details')).toHaveLength(27)
    const appTitles = Array.from(document.querySelectorAll('.pc-cards summary'), el => el.textContent)
    expect(appTitles.filter(name => name?.includes('Frequency Relay'))).toHaveLength(1)
    expect(appTitles.some(name => name?.includes('Sales Flow'))).toBe(false)
    expect(document.body.textContent).toContain('Business add-ons')
    expect(document.body.textContent).not.toContain('Personal add-ons')
    for(const name of ['5 check-in stations','Sales Flow','Marketplace','Websites','Check-in & Loyalty']) expect(document.body.textContent).toContain(name)
  })
})
