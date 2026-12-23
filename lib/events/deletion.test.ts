import { beforeEach, describe, expect, it, vi } from 'vitest'

// The money half of a delete (LIVE-4808, LIVE-4809): how many tickets the cascade would strand.
const state = vi.hoisted(() => ({
  events: [] as Record<string, unknown>[],
  eventsError: null as { message: string } | null,
  counts: [] as { count: number | null; error: { message: string } | null }[],
  asked: [] as string[][],
  filters: [] as string[],
}))
vi.mock('@/lib/log', () => ({ log: { warn: () => undefined } }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (table: string) => {
  const q: Record<string, unknown> = {
    select: () => q, eq: () => q, order: () => q,
    gt: (col: string, val: unknown) => { if (table === 'event_tickets') state.filters.push(`${col}>${val}`); return q },
    in: (_c: string, ids: string[]) => { state.asked.push(ids); return q },
    or: (f: string) => { state.filters.push(f); return table === 'events' ? q : Promise.resolve(state.counts.shift() ?? { count: 0, error: null }) },
    limit: async () => ({ data: state.eventsError ? null : state.events, error: state.eventsError }),
  }
  return q
} }) }))
import { countEventTicketsHoldingMoney, countSpaceTicketsHoldingMoney, countTicketsHoldingMoney } from './deletion'

beforeEach(() => { state.events = []; state.eventsError = null; state.counts = []; state.asked = []; state.filters = [] })

describe('countTicketsHoldingMoney', () => {
  it('counts paid and still-being-paid tickets, never comps', async () => {
    state.counts = [{ count: 2, error: null }]
    expect(await countTicketsHoldingMoney(['a'])).toBe(2)
    expect(state.filters[0]).toBe('amount_cents>0')
    expect(state.filters[1]).toMatch(/^status\.eq\.succeeded,and\(status\.eq\.pending,payment_processing_at\.not\.is\.null\),and\(status\.eq\.pending,created_at\.gt\./)
  })
  it('asks about a long series in parts and adds them up', async () => {
    state.counts = [{ count: 1, error: null }, { count: 4, error: null }]
    expect(await countTicketsHoldingMoney(Array.from({ length: 250 }, (_, i) => `e${i}`))).toBe(5)
    expect(state.asked.map((p) => p.length)).toEqual([200, 50])
  })
  it('is null, never zero, when the read fails', async () => {
    state.counts = [{ count: null, error: { message: 'down' } }]
    expect(await countTicketsHoldingMoney(['a'])).toBeNull()
  })
})

describe('countSpaceTicketsHoldingMoney', () => {
  const at = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString()
  it('looks at dates still to come and cancelled ones, not finished ones', async () => {
    state.events = [
      { id: 'next', starts_at: at(5), ends_at: null, time_zone: 'America/Denver', is_cancelled: false },
      { id: 'over', starts_at: at(-9), ends_at: at(-9), time_zone: 'America/Denver', is_cancelled: false },
      { id: 'off', starts_at: at(-9), ends_at: at(-9), time_zone: 'America/Denver', is_cancelled: true },
    ]
    state.counts = [{ count: 3, error: null }]
    expect(await countSpaceTicketsHoldingMoney('s')).toBe(3)
    expect(state.asked).toEqual([['next', 'off']])
  })
  it('is null when the events cannot be read', async () => {
    state.eventsError = { message: 'down' }
    expect(await countSpaceTicketsHoldingMoney('s')).toBeNull()
  })
})

describe('countEventTicketsHoldingMoney', () => {
  it('counts every date the delete would take, not only the one named', async () => {
    state.events = [{ id: 'k1' }, { id: 'k2' }]
    state.counts = [{ count: 1, error: null }]
    expect(await countEventTicketsHoldingMoney('anchor')).toBe(1)
    expect(state.asked).toEqual([['anchor', 'k1', 'k2']])
  })
  it('is null when the other dates cannot be read', async () => {
    state.eventsError = { message: 'down' }
    expect(await countEventTicketsHoldingMoney('anchor')).toBeNull()
  })
})
