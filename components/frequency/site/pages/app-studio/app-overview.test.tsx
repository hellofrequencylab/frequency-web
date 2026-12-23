import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { JSDOM } from 'jsdom'
import { appIds, appSlug, PRODUCTS } from '@/lib/apps/products'
import { buildGate } from '@/app/(brief)/build/_library/gate'
import { appLibraryLinks } from '@/app/(marketing)/build/apps/app-library-links'
import AppInfoPage, { dynamic, metadata } from '@/app/(marketing)/build/apps/[slug]/page'
import { appNotes } from '@/app/(marketing)/build/apps/app-notes'
import { destinations, priceOf, shelfOf } from './app-overview'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { findOverview, overviewUrl, relatedApps, screenUrl, stories } from './app-overviews'

vi.mock('@/app/(brief)/build/_library/gate', () => ({ buildGate: vi.fn() }))
vi.mock('@/app/(marketing)/build/apps/app-library-links', () => ({ appLibraryLinks: vi.fn() }))

const links = { library: '/build', planner: '/build/app-catalog', launcher: '/apps',
  entries: { chart: '/apps/onesky', cards:'/apps/membership-card', market:'/market' },
  space: { launcher:'/apps?space=example', entries: { chart:'/spaces/example/onesky', time:'/spaces/example/settings/calendar', sales:'/crm', cards:'/space-cards' } },
}

describe('App information pages', () => {
  it('enforces the parent gate before looking up even an unknown name', async () => {
    vi.mocked(buildGate).mockResolvedValueOnce('locked')
    expect(await AppInfoPage({ params:Promise.resolve({slug:'x'}) })).toBe('locked')
    expect(buildGate).toHaveBeenCalledWith('apps', { bare: true })
    expect(appLibraryLinks).not.toHaveBeenCalled()
    expect(metadata.robots).toMatchObject({index:false})
    expect(dynamic).toBe('force-dynamic')
  })
  it('creates exactly one distinct page for each app, including shared products', () => {
    expect(Object.keys(stories).sort()).toEqual([...appIds].sort())
    expect(new Set(Object.values(stories).map(story=>story.does)).size).toBe(27)
    for (const slug of ['constructor','hasOwnProperty','sales-flow','regulars','listen','housing','no-such-app']) {
      expect(findOverview(slug)).toBeUndefined()
    }
  })
  it.each(appIds)('%s says what it does in plain, short sentences', key => {
    const { does, points, start, access, screen } = stories[findOverview(appSlug(key))!]
    const words = [does, ...points.flat(), ...start, access, screen]
    expect(does.split(' ').length).toBeLessThanOrEqual(25)
    for (const [title, detail] of points) {
      expect(title.split(' ').length).toBeLessThanOrEqual(6)
      expect(detail.split(' ').length).toBeLessThanOrEqual(25)
    }
    for (const line of [does, ...points.map(p => p[1]), ...start, access, screen]) expect(line).toMatch(/\.$/)
    for (const line of words) {
      expect(line.trim()).toBeTruthy()
      // House voice: no em dashes, no internal ticket numbers, no typed prices (those come from the catalog).
      expect(line).not.toMatch(/\u2014|\b(LIVE|SCAN|ADR|OWN)-\d|\$\d/)
    }
  })
  it.each(appIds)('%s has its own real screenshot, with no camera or location data inside', key => {
    const image = readFileSync(join(process.cwd(), 'public', screenUrl(findOverview(appSlug(key))!)))
    expect(image.toString('ascii',8,12)).toBe('WEBP')
    expect(image.length).toBeGreaterThan(8000)
    expect(image.length).toBeLessThan(400_000)
    expect(image.includes(Buffer.from('EXIF'))).toBe(false)
  })
  it.each(appIds)('renders %s as one page with its shelf, price, picture, points and steps', async key => {
    const slug = appSlug(key)
    const id = findOverview(slug)!
    expect(id).toBe(key)
    expect(overviewUrl(id)).toBe('/build/apps/'+slug)
    expect(overviewUrl(id,true)).toBe('#about/'+slug)
    vi.mocked(buildGate).mockResolvedValueOnce('locked')
    const initial = vi.mocked(appLibraryLinks).mock.calls.length
    expect(await AppInfoPage({ params:Promise.resolve({slug}) })).toBe('locked')
    expect(appLibraryLinks).toHaveBeenCalledTimes(initial)
    vi.mocked(buildGate).mockResolvedValueOnce(null)
    vi.mocked(appLibraryLinks).mockResolvedValueOnce(links)
    const page = await AppInfoPage({params:Promise.resolve({slug})})
    const dom = new JSDOM(renderToStaticMarkup(page))
    const d = dom.window.document
    expect(d.querySelector('h1')?.textContent).toBe(PRODUCTS[id][0])
    expect(d.querySelector('.ao-kicker')?.textContent).toBe(shelfOf(id))
    expect(d.querySelector('.ao-does')?.textContent).toBe(stories[id].does)
    expect(d.querySelector('.ao-price')?.textContent).toBe(priceOf(id))
    const image = d.querySelector('.ao-screen > button img')
    expect(image?.getAttribute('src')).toBe(screenUrl(id))
    expect(image?.getAttribute('alt')).toContain(stories[id].screen)
    expect(existsSync(join(process.cwd(), 'public', image!.getAttribute('src')!))).toBe(true)
    expect(Array.from(d.querySelectorAll('.ao-points h2'),h=>h.textContent)).toEqual(stories[id].points.map(p=>p[0]))
    expect(Array.from(d.querySelectorAll('.ao-begin li'),li=>li.textContent)).toEqual([...stories[id].start])
    expect(d.querySelector('.ao-begin')?.textContent).toContain(stories[id].access)
    expect(!!d.querySelector('.ao-begin a[href="/build/app-catalog"]')).toBe(id!=='market')
    expect(d.querySelector('.ao-page')?.textContent).not.toContain(appNotes[id].evidence)
    expect(d.querySelector('a[href="/build/apps"]')).toBeTruthy()
    expect(d.querySelector('.ao-continue a:last-child')?.getAttribute('href')).toMatch(/^\/build\/apps\//)
    const targets = relatedApps(id,appNotes[id].related)
    expect(targets.length).toBeGreaterThan(0)
    expect(targets).not.toContain(id)
    expect(Array.from(d.querySelectorAll('.ao-related a'),a=>a.getAttribute('href'))).toEqual(targets.map(target=>overviewUrl(target)))
    if (id==='time') expect(d.querySelector('.ao-actions a')?.getAttribute('href')).toBe(links.space.entries.time)
    dom.window.close()
  })
  it('reads prices from the catalog and never prices a pilot or an app on hold', () => {
    expect(priceOf('book')).toBe('Business, from $49 a month')
    expect(priceOf('partner')).toBe('Collective, $149 a month')
    expect(priceOf('network')).toBe('Network, from $476 a month')
    expect([priceOf('events'),priceOf('guide'),priceOf('device'),priceOf('market')]).toEqual(['Free','Pilot','Pilot','On hold'])
  })
  it('keeps personal, business and unavailable destinations distinct', () => {
    expect(destinations('messages', links)).toEqual([{label:'Open Sales Flow',href:'/crm'}])
    expect(destinations('market', links)).toEqual([])
    expect(destinations('cards', links).map(a=>a.href)).toEqual(['/apps/membership-card'])
    expect(destinations('chart', links).map(a=>a.href)).toEqual(['/apps/onesky','/spaces/example/onesky'])
    expect(destinations('time', { ...links, space: undefined })).toEqual([])
  })
})
