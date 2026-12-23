import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

// LIVE-4817. The directory drew a failed read as "no Circles", and a search only looked through the first 500
// names. A Circle kept out of the lists stays out of both.

type Row = Record<string, unknown>
const fx = vi.hoisted(() => ({ circles: [] as Record<string, unknown>[], mine: [] as string[], failFrom: -1, statuses: [] as unknown[] }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({
  auth: { getUser: async () => ({ data: { user: { id: 'u' } } }) },
  from(table: string) {
    let from = 0, to = Infinity, single = false
    const q: Record<string, unknown> = {}
    for (const m of ['select', 'eq', 'order']) q[m] = () => q
    q.in = (_: string, v: unknown[]) => { if (table === 'circles') fx.statuses = v; return q }
    q.limit = (n: number) => { to = n - 1; return q }
    q.range = (a: number, b: number) => { from = a; to = b; return q }
    q.maybeSingle = () => { single = true; return q }
    q.then = (resolve: (v: unknown) => void) => {
      if (table === 'profiles') return resolve({ data: single ? { id: 'p', home_lat: null, home_lng: null } : [], error: null })
      if (table === 'memberships') return resolve({ data: fx.mine.map((circle_id) => ({ circle_id })), error: null })
      if (table !== 'circles') return resolve({ data: [], error: null })
      if (fx.failFrom >= 0 && from >= fx.failFrom) return resolve({ data: null, error: { message: 'down' } })
      // The server never answers with more than 1,000 rows.
      return resolve({ data: fx.circles.slice(from, Math.min(to + 1, from + 1000)), error: null })
    }
    return q
  },
}) }))
vi.mock('@/lib/crew/boost', () => ({ activeBoostIds: async () => new Set() }))
vi.mock('@/lib/page-content', () => ({ resolvePageContent: async () => ({ title: 't', description: 'd' }) }))
vi.mock('@/lib/circles/templates-data', () => ({ templatesEnabled: async () => false, getActiveTemplates: async () => [] }))
vi.mock('@/lib/circles/index-pulse', () => ({ loadCirclePulse: async () => new Map() }))
vi.mock('@/components/compose/new-circle-compose', () => ({ NewCircleCompose: () => null }))
vi.mock('@/components/circles/circles-map', () => ({ MapZone: ({ children }: { children: React.ReactNode }) => children, MapBanner: () => null, FindNearMeButton: () => null }))
vi.mock('@/components/frequency/members/circles/circles-map', () => ({ FqCirclesMapBanner: () => null, FqFindNearMe: () => null }))
vi.mock('@/components/frequency/members/shared/hub-links', () => ({ HubLinks: () => null }))
vi.mock('@/components/frequency/members/shared/kit-tools', () => ({ FqFacetMenu: () => null, FqFindField: () => null, FqClearLink: () => null }))

const { getCirclesIndexData } = await import('./index-data')
const { FqCirclesBody } = await import('@/components/frequency/members/circles/circles-body')

const circle = (n: number, over: Row = {}): Row => ({
  id: `c${String(n).padStart(5, '0')}`, name: `Circle ${String(n).padStart(5, '0')}`, slug: `c-${n}`, about: null, type: 'in-person', member_count: 1,
  member_cap: 50, status: 'active', created_at: '2026-01-01T00:00:00Z', latitude: null, longitude: null, neighborhood: null, image_url: null,
  featured_at: null, unlisted: false, topical_channel_id: null, circle_channels: [], channel: null, space: null, host: null, hub: null, ...over,
})
const names = (d: { cards: { name: string }[] }) => d.cards.map((c) => c.name)

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  fx.failFrom = -1
  fx.mine = []
  fx.circles = Array.from({ length: 1200 }, (_, i) => circle(i))
})

describe('searching the Circles directory', () => {
  it('finds one past the first thousand', async () => {
    fx.circles.push(circle(1200, { name: 'Zither night' }))
    const d = await getCirclesIndexData({ q: 'zither' })
    expect(names(d)).toEqual(['Zither night'])
    expect(d.hitFetchCap).toBe(false)
  })
  it('never finds an unlisted Circle, unless the reader is in it', async () => {
    fx.circles.push(circle(1200, { id: 'hidden', name: 'Zither secret', unlisted: true }))
    expect(names(await getCirclesIndexData({ q: 'zither' }))).toEqual([])
    fx.mine = ['hidden']
    expect(names(await getCirclesIndexData({ q: 'zither' }))).toEqual(['Zither secret'])
    expect(fx.statuses).toEqual(['forming', 'active'])
  })
  it('the open list still stops at 500 and says so', async () => {
    const d = await getCirclesIndexData({})
    expect(d.cards).toHaveLength(500)
    expect(d.hitFetchCap).toBe(true)
  })
})

describe('when the Circles could not be read', () => {
  it('the page says it failed and never that there are none', async () => {
    fx.failFrom = 0
    const d = await getCirclesIndexData({})
    expect(d.readFailed).toBe(true)
    const html = renderToStaticMarkup(FqCirclesBody({ data: d, params: {} }))
    expect(html).toContain('Circles did not load')
    expect(html).not.toContain('Yours could be')
  })
  it('a search that lost its second page is a failure, not a short answer', async () => {
    fx.failFrom = 1000
    const d = await getCirclesIndexData({ q: 'circle' })
    expect(d).toMatchObject({ readFailed: true, cards: [] })
    expect(renderToStaticMarkup(FqCirclesBody({ data: d, params: { q: 'circle' } }))).not.toContain('No Circles match')
  })
  it('a directory that really is empty is not a failure', async () => {
    fx.circles = []
    expect((await getCirclesIndexData({})).readFailed).toBe(false)
  })
})
