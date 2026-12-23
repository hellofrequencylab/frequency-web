import { beforeEach, describe, expect, it, vi } from 'vitest'
const refresh = vi.hoisted(() => vi.fn())
vi.mock('server-only', () => ({}))
vi.mock('./site-cache', () => ({ refreshSite: refresh }))
vi.mock('@/lib/log', () => ({ log: { error: vi.fn() }, briefError: String }))
import { refreshChangedWebsites, refreshSpaceWebsites } from './source-refresh'

type Row = Record<string, unknown>
const NOW = new Date('2026-12-21T12:00:00Z')
const minutesAgo = (n: number) => new Date(NOW.getTime() - n * 60_000).toISOString()
let tables: Record<string, Row[]>
let broken: string | null
/** A small in-memory table reader that applies the filters the code asks for. */
const admin = { from: (table: string) => {
  let rows = [...(tables[table] ?? [])]
  const answer = () => (broken === table ? { data: null, error: { message: 'down' } } : { data: rows, error: null })
  const q = {
    select: () => q, order: () => q,
    gte: (key: string, value: string) => { rows = rows.filter((r) => String(r[key]) >= value); return q },
    in: async (key: string, values: string[]) => { rows = rows.filter((r) => values.includes(String(r[key]))); return answer() },
    range: async (from: number, to: number) => { rows = rows.slice(from, to + 1); return answer() },
  }
  return q
} } as never
const site = (id: string, published = true, parent_id: string | null = null) => ({ id, slug: id, parent_id, preferences: { websitePublished: published } })
const refreshed = () => refresh.mock.calls.map(([slug]) => slug).sort()

beforeEach(() => {
  refresh.mockReset(); broken = null
  tables = { events: [], commerce_products: [], spaces: [site('studio'), site('shop'), site('draft', false), site('network'), site('chapter', true, 'network'), site('quiet')] }
})
describe('a published website follows its Events and products', () => {
  it('refreshes the sites whose Event or product just changed, once each, and no other', async () => {
    tables.events = [{ id: '1', space_id: 'studio', host_space_id: 'studio', updated_at: minutesAgo(2) }, { id: '2', space_id: 'studio', host_space_id: null, updated_at: minutesAgo(3) }, { id: '3', space_id: 'quiet', host_space_id: null, updated_at: minutesAgo(60) }]
    tables.commerce_products = [{ id: '1', owner_space_id: 'shop', booking_space_id: null, updated_at: minutesAgo(1) }]
    expect(await refreshChangedWebsites(admin, NOW)).toBe(2)
    expect(refreshed()).toEqual(['shop', 'studio'])
  })
  it('refreshes the Network site when a chapter Event changes', async () => {
    tables.events = [{ id: '1', space_id: 'chapter', host_space_id: null, updated_at: minutesAgo(1) }]
    await refreshChangedWebsites(admin, NOW)
    expect(refreshed()).toEqual(['chapter', 'network'])
  })
  it('leaves an unpublished website alone', async () => {
    tables.events = [{ id: '1', space_id: 'draft', host_space_id: null, updated_at: minutesAgo(1) }]
    expect(await refreshChangedWebsites(admin, NOW)).toBe(0)
    expect(refresh).not.toHaveBeenCalled()
  })
  it('still covers a change after one missed five-minute run', async () => {
    tables.events = [{ id: '1', space_id: 'studio', host_space_id: null, updated_at: minutesAgo(10) }]
    expect(await refreshChangedWebsites(admin, NOW)).toBe(1)
  })
  it('reads past the first page of changes', async () => {
    tables.events = Array.from({ length: 501 }, (_, i) => ({ id: String(i), space_id: i === 500 ? 'shop' : 'studio', host_space_id: null, updated_at: minutesAgo(1) }))
    await refreshChangedWebsites(admin, NOW)
    expect(refreshed()).toEqual(['shop', 'studio'])
  })
  it.each(['events', 'commerce_products', 'spaces'])('does not break the publishing job when %s cannot be read, and the next run recovers', async (table) => {
    tables.events = [{ id: '1', space_id: 'studio', host_space_id: null, updated_at: minutesAgo(1) }]
    broken = table
    expect(await refreshChangedWebsites(admin, NOW)).toBe(0)
    broken = null
    expect(await refreshChangedWebsites(admin, NOW)).toBe(1)
  })
  it('a deleted Event or product refreshes its own site and the Network above it, and skips blanks', async () => {
    expect(await refreshSpaceWebsites(admin, ['chapter', null, undefined])).toBe(2)
    expect(refreshed()).toEqual(['chapter', 'network'])
    refresh.mockReset()
    expect(await refreshSpaceWebsites(admin, [null])).toBe(0)
    broken = 'spaces'
    expect(await refreshSpaceWebsites(admin, ['studio'])).toBe(0)
  })
})
