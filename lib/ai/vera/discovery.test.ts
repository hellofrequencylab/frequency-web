import { createClient } from '@supabase/supabase-js'
import { beforeEach, expect, it, vi } from 'vitest'
import { executeReadTool } from './read-tools'

const data = vi.hoisted(() => ({ client: null as unknown }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => data.client }))

const reads: URL[] = []
type Row = Record<string, unknown>
const tables: Record<string, Row[]> = {}
const event = (i: number) => ({
  id: 'id-' + i, title: 'Event ' + i, slug: 'event-' + i, starts_at: '2099-10-31T18:00:00Z',
  time_zone: 'America/Los_Angeles', price_cents: 0, space_id: null, capacity: 1,
})
const practice = (i: number) => ({
  id: 'p' + i, title: 'Practice ' + i, duration_min: 5, space_id: null,
})
let incomplete = ''
beforeEach(() => {
  reads.length = 0
  incomplete = ''
  for (const table of Object.keys(tables)) delete tables[table]
  data.client = createClient('https://fixture.invalid', 'test', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: async (url, init) => {
      if (init?.method !== 'GET') throw Error('Read expected')
      const query = new URL(String(url))
      reads.push(query)
      const table = query.pathname.split('/').at(-1)!
      const rows = tables[table] ?? []
      const offset = Number(query.searchParams.get('offset'))
      const limit = Number(query.searchParams.get('limit') ?? 1000)
      const total = rows.length + Number(table === incomplete)
      return new Response(JSON.stringify(rows.slice(offset, offset + limit)), {
        headers: { 'content-type': 'application/json', 'content-range': '0-0/' + total },
      })
    } },
  })
})

it('checks beyond twelve full events and cites only available listings', async () => {
  tables.events = Array.from({ length: 14 }, (_, i) => event(i))
  tables.event_rsvps = tables.events.slice(0, 12).map(e => ({ event_id: e.id }))
  const cite = vi.fn()
  const answer = await executeReadTool('find_events', { freeOnly: true }, { cite })
  expect(answer).toContain('Event 12')
  expect(answer).not.toContain('Event 11')
  expect(cite).toHaveBeenCalledTimes(2)
  expect(reads).toHaveLength(3)
})

it('narrows an explicit host date before the result limit and preserves the local day', async () => {
  tables.events = [event(1)]
  const result = await executeReadTool('find_events', { date: '2099-10-31', afterHour: 18 })
  expect(result).toContain('Event 1')
  expect(reads[0].searchParams.getAll('starts_at')).toEqual(['gte.2099-10-31T18:00:00.000Z', 'lt.2099-11-01T00:00:00.000Z'])
})

it('rejects an impossible date without reading the catalog', async () => {
  expect(await executeReadTool('find_events', { date: '2099-02-30' })).toMatch(/date/i)
  expect(reads).toHaveLength(0)
})

it('distinguishes incomplete seat data from a confirmed empty result', async () => {
  tables.events = [event(1)]
  incomplete = 'event_rsvps'
  const cite = vi.fn()
  const result = await executeReadTool('find_events', {}, { cite })
  expect(result).toMatch(/cannot verify|unavailable/i)
  expect(cite).not.toHaveBeenCalled()
})

it('looks beyond unrelated recent Practices without widening permissions or duration', async () => {
  tables.practices = [...Array.from({ length: 200 }, (_, i) => practice(i)), { ...practice(201), title: 'Guitar' }]
  const result = await executeReadTool('find_practices', { topic: 'Guitar', maxMinutes: 5 })
  expect(result).toContain('Guitar')
  expect(reads).toHaveLength(2)
  for (const url of reads) {
    expect(url.searchParams.get('status')).toBe('eq.approved')
    expect(url.searchParams.get('is_public')).toBe('eq.true')
    expect(url.searchParams.getAll('duration_min')).toEqual(['gt.0', 'lte.5'])
    expect(url.searchParams.get('order')).toContain('id.')
  }
})

it('keeps a bounded search honest when no Practice fits', async () => {
  tables.practices = Array.from({ length: 800 }, (_, i) => practice(i))
  const result = await executeReadTool('find_practices', { topic: 'Guitar' })
  expect(reads).toHaveLength(3)
  expect(result).toMatch(/selection/)
})

it('places an equally relevant five-minute Practice before shorter alternatives', async () => {
  tables.practices = [{ ...practice(1), duration_min: 2 }, practice(2)]
  const result = await executeReadTool('find_practices', { maxMinutes: 5 })
  expect(result.indexOf('Practice 2')).toBeGreaterThan(0)
  expect(result.indexOf('Practice 2')).toBeLessThan(result.indexOf('Practice 1'))
})
