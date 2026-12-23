import { JSDOM, VirtualConsole } from 'jsdom'
import { describe, expect, it, vi } from 'vitest'
import { GET } from '@/app/(main)/apps/mindmap-studio/canvas/route'
import { buildMap, starter, styledMap, type StyledMap } from '@/lib/mindmap-studio/guide'
import graph from './graph.json'
import { OWN_MAP_POLICY, forOwnMaps, ownMapDocument } from './own-document'

const signed = vi.hoisted(() => ({ in: true }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => signed.in ? { id: 'p' } : null }))

async function open() {
  const errors: Error[] = []
  const dom = new JSDOM(await ownMapDocument(), {
    runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: new VirtualConsole().on('jsdomError', e => errors.push(e)),
    beforeParse(w) {
      Object.defineProperties(w.HTMLElement.prototype, { clientWidth: { get: () => 1280 }, clientHeight: { get: () => 800 } })
      Object.defineProperty(w.document, 'fonts', { value: { ready: Promise.resolve() } })
      Object.defineProperty(w, 'structuredClone', { value: structuredClone })
      Object.defineProperty(w.HTMLCanvasElement.prototype, 'getContext', { value: () => ({ measureText: (s: string) => ({ width: s.length * 10 }) }) })
    },
  })
  const { window } = dom
  const send = (map: StyledMap) => window.dispatchEvent(new window.MessageEvent('message', { data: { ownMap: map }, source: window as never }))
  const click = (selector: string) => {
    const el = window.document.querySelector(selector)
    expect(el, selector).toBeTruthy()
    el!.dispatchEvent(new window.MouseEvent('click', { bubbles: true }))
  }
  return { document: window.document, send, click, close: () => { window.close(); expect(errors).toEqual([]) } }
}
const map = (name: string, parts = 4) => { const a = starter('business'); return styledMap(buildMap({ ...a, name, parts: a.parts.slice(0, parts) }))! }

describe('The renderer for a Space’s own map', () => {
  it('carries none of the gated system map', async () => {
    const html = await ownMapDocument()
    const own = Object.values(map('x').graph.nodes).map(n => n.desc)
    for (const n of Object.values(graph.nodes)) if (n.desc.length > 30 && !own.includes(n.desc)) expect(html.includes(n.desc), n.desc).toBe(false)
    for (const line of ['A Circle brings its members together', 'Friends start a local Circle', 'Repository snapshot', 'Proposed Space plan', 'discover/circles']) expect(html).not.toContain(line)
    expect(() => forOwnMaps('/*own:[]*/[1]')).toThrow()
  })
  it('needs a signed-in member, and carries a policy that lets it load nothing', async () => {
    const page = await GET()
    expect(page.status).toBe(200)
    const policy = new JSDOM(await page.text()).window.document.querySelector('meta[http-equiv="Content-Security-Policy"]')!.getAttribute('content')
    expect(policy).toBe(OWN_MAP_POLICY)
    expect(policy).toContain("default-src 'none'")
    expect(policy).not.toMatch(/connect-src|https?:/)
    signed.in = false
    expect((await GET()).status).toBe(401)
  })
  it('draws all four styles for one to five parts, and shows what a person typed as text', async () => {
    const { document, send, click, close } = await open()
    try {
      for (const parts of [1, 2, 3, 4]) {
        send(map('<img src=x onerror=alert(1)>', parts))
        click('[data-do="view:flows"]')
        expect(document.querySelectorAll('.cycle-area')).toHaveLength(parts)
        click('[data-do="orbit:whole"]')
        expect(document.querySelectorAll('.radial-item')).toHaveLength(parts)
        click('[data-do="view:index"]')
        expect(document.querySelectorAll('.branch')).toHaveLength(parts)
        click('[data-do="view:map"]')
        expect(document.querySelectorAll('.pole')).toHaveLength(2)
        expect(document.querySelector('#board img, .identity img[src]')).toBeNull()
      }
    } finally { close() }
  })
  it('gives each part its own color, from Frequency or from the Space', async () => {
    const { document, send, close } = await open()
    const strokes = () => new Set([...document.querySelectorAll('#board [stroke^="#"]')].map(n => n.getAttribute('stroke')!.toUpperCase()))
    try {
      send(map('House'))
      for (const c of ['#FF9BD8', '#FFC46B', '#89F1C0', '#B8A2FF']) expect(strokes()).toContain(c)
      const mine = { dark: ['#111111', '#222222', '#333333', '#444444', '#555555'], light: ['#666666', '#777777', '#888888', '#999999', '#AAAAAA'] }
      send({ ...map('Mine'), colors: mine })
      for (const c of mine.dark.slice(0, 4)) expect(strokes()).toContain(c)
      send({ ...map('Mine'), colors: mine, theme: 'light' })
      for (const c of mine.light.slice(0, 4)) expect(strokes()).toContain(c)
    } finally { close() }
  })
  it('keeps the chosen style when an answer changes, and hears each click once', async () => {
    const { document, send, click, close } = await open()
    try {
      send(map('One')); click('[data-do="view:flows"]')
      send(map('Two')); send(map('Three'))
      expect(document.querySelector('.identity span')?.textContent).toBe('Three')
      expect(document.querySelectorAll('.cycle-area')).toHaveLength(4)
      click('[data-do="next"]')
      expect(document.querySelector('[data-do="play"]')?.textContent).toBe('Step 1 of 4')
    } finally { close() }
  })
})
