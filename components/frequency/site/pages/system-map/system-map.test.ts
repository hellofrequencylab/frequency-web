import { describe, expect, it, vi } from 'vitest'
import { JSDOM } from 'jsdom'
import { buildGate } from '@/app/(brief)/build/_library/gate'
import SystemMapPage, { dynamic, metadata } from '@/app/(marketing)/build/system-map/page'
import graph from './graph.json'
import { mapDocument } from './map-document'
import { BUILD_PAGES } from '@/app/(brief)/build/build-pages'
import { PRIVATE_PAGES } from '@/lib/how/brief-events'

vi.mock('@/app/(brief)/build/_library/gate', () => ({ buildGate: vi.fn() }))
vi.mock('@/components/frequency/site/shell/private-page-tracker', () => ({ PrivatePageTracker: () => null }))

describe('Frequency system map', () => {
  it('keeps the system map gated, unindexed and registered in the library', async () => {
    vi.mocked(buildGate).mockResolvedValueOnce('locked')
    expect(await SystemMapPage()).toBe('locked')
    expect(buildGate).toHaveBeenCalledWith('system-map', { bare: true })
    expect(dynamic).toBe('force-dynamic')
    expect(metadata.robots).toMatchObject({ index: false, follow: false })
    expect(BUILD_PAGES.some((p) => p.href === '/build/system-map')).toBe(true)
    expect(PRIVATE_PAGES).toContain('/build/system-map')
  })

  it('links every node and keeps every branch reachable in both directions', () => {
    const nodes: Record<string, { parent?: string; children: string[]; links: string[]; href: string; destination: string }> =
      graph.nodes
    const seen = new Set<string>()
    function check(id: string, parent?: string) {
      const n = nodes[id]
      expect(n, id).toBeDefined()
      expect(seen.has(id), id).toBe(false)
      seen.add(id)
      expect(n.parent).toBe(parent)
      expect(n.href).toMatch(/^\/[a-z0-9][a-z0-9/-]*$/i)
      expect(n.destination).toBeTruthy()
      for (const ref of n.links) expect(nodes[ref], ref).toBeDefined()
      for (const k of n.children) check(k, id)
    }
    for (const id of ['left', 'right', ...graph.rootIds]) check(id)
    expect(seen.size).toBe(Object.keys(nodes).length)
    expect(nodes.house.children).toHaveLength(6)
    expect(nodes.moreStarters.children).toHaveLength(10)
    expect(nodes.wildBase.children).toHaveLength(8)
    expect(nodes.heartYear.children).toHaveLength(12)
  })

  it('opens on dark Cycle, changes theme in place and shows all four links', async () => {
    const html = await mapDocument()
    expect(html).not.toMatch(/%%\w+%%/)
    const dom = new JSDOM(html, {
      url: 'https://frequencylocal.com/build/system-map',
      runScripts: 'dangerously',
      pretendToBeVisual: true,
      beforeParse(window) {
        Object.defineProperties(window.HTMLElement.prototype, {
          clientWidth: { get: () => 1280 },
          clientHeight: { get: () => 800 },
        })
        Object.defineProperty(window.document, 'fonts', { value: { ready: Promise.resolve() } })
        Object.defineProperty(window, 'structuredClone', { value: structuredClone })
        Object.defineProperty(window.HTMLCanvasElement.prototype, 'getContext', {
          value: () => ({ measureText: (s: string) => ({ width: s.length * 10 }) }),
        })
      },
    })
    try {
      const { document, MouseEvent } = dom.window
      const click = (s: string) => {
        const el = document.querySelector(s)
        expect(el, s).toBeTruthy()
        el!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      }
      expect(document.body.dataset.theme).toBe('stage')
      expect(document.querySelectorAll('.cycle-area')).toHaveLength(5)
      expect(document.querySelector('[data-id="events"] .node-jump')?.getAttribute('href')).toBe(
        'https://frequencylocal.com/discover/events',
      )
      click('[data-do="browse"]')
      expect(document.querySelectorAll('#panel .directory a[href]')).toHaveLength(Object.keys(graph.nodes).length)
      for (const id of ['programs', 'programsL', 'house', 'wildheart', 'wildBase']) {
        const selector = '[data-do="branch:' + id + '"]'
        click(selector)
        expect(document.querySelector(selector)?.getAttribute('aria-expanded')).toBe('true')
      }
      click('[data-do="read:wildBasePart1"]')
      expect(document.querySelector('#panel .area-source')?.getAttribute('href')).toBe(
        'https://frequencylocal.com/discover/journeys/wildheart-foundation',
      )
      click('[data-do="close"]')
      click('[data-do="switchTheme"]')
      expect(document.body.dataset.theme).toBe('commons')
      click('[data-do="node:circles"]')
      expect(document.querySelectorAll('[data-pair]')).toHaveLength(4)
      click('[data-do="close"]')
      click('[data-do="switchTheme"]')
      expect(document.body.dataset.theme).toBe('stage')
      expect(document.querySelectorAll('[data-pair]')).toHaveLength(4)
    } finally {
      dom.window.close()
    }
  })
})
