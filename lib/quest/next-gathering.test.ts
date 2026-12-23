import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ rsvps: [] as unknown[], events: [] as Record<string, unknown>[] }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      let rows = (table === 'event_rsvps' ? state.rsvps : state.events) as Record<string, unknown>[]
      const q: Record<string, unknown> = {
        select: () => q, gte: () => q, order: () => q, in: () => q,
        eq: (col: string, value: unknown) => { if (table === 'events') rows = rows.filter((r) => r[col] === value); return q },
        is: (col: string, value: unknown) => { rows = rows.filter((r) => (r[col] ?? null) === value); return q },
        limit: (n: number) => Promise.resolve({ data: rows.slice(0, n) }),
        then: (done: (v: unknown) => unknown) => Promise.resolve({ data: rows }).then(done),
      }
      return q
    },
  }),
}))
import { getNextGathering } from './next-gathering'

const event = { id: 'e', title: 'Walk', slug: 'walk', starts_at: '2099-01-01T07:00:00Z', location: '12 Sample St', city: 'Encinitas', region: 'CA', hide_address: true, is_cancelled: false, status: 'published', visibility: 'public', removed_at: null }
const seat = (status: string, approval_status = 'none') => { state.rsvps = [{ status, approval_status, event }] }

describe('the next gathering on My Quest (LIVE-4750)', () => {
  beforeEach(() => { state.rsvps = []; state.events = [] })

  it('gives a hidden address only to someone the host let in', async () => {
    seat('going')
    expect((await getNextGathering('me'))?.location).toBe('12 Sample St')
    seat('maybe')
    expect((await getNextGathering('me'))?.location).toBe('Encinitas, CA')
    seat('going', 'pending')
    expect((await getNextGathering('me'))?.location).toBe('Encinitas, CA')
  })

  it('falls back to a public event only, with its address still hidden', async () => {
    state.events = [{ ...event, slug: 'draft', status: 'draft' }, { ...event, slug: 'private', visibility: 'private' }, { ...event, slug: 'gone', removed_at: '2026-01-01' }, event]
    expect(await getNextGathering('me')).toMatchObject({ slug: 'walk', location: 'Encinitas, CA', rsvped: false })
  })
})
