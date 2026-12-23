import { beforeEach, describe, expect, it, vi } from 'vitest'

// The columns the database refuses to a member's own session (20270330000000_events_pii_column_revoke.sql).
const REFUSED = ['street', 'postal_code', 'geog', 'location', 'venue_name', 'organizer_contact', 'venmo_handle', 'online_url']
const state = vi.hoisted(() => ({ rows: {} as Record<string, unknown[]>, logged: [] as unknown[] }))
vi.mock('@/lib/log', () => ({ log: { error: (...args: unknown[]) => { state.logged.push(args) } } }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from: (table: string) => {
      let refused = false
      const q: Record<string, unknown> = {
        select: (cols: string) => { refused = REFUSED.some((c) => new RegExp(`\\b${c}\\b`).test(cols)); return q },
        eq: () => q, or: () => q, in: () => q, is: () => q, gte: () => q, order: () => q,
        limit: () => Promise.resolve(refused ? { data: null, error: { message: 'permission denied for table events' } } : { data: state.rows[table] ?? [], error: null }),
      }
      return q
    },
  }),
}))
import { loadMyEvents } from './my-events'

const row = { id: 'e', slug: 'walk', title: 'Walk', starts_at: '2099-01-01T07:00:00Z', time_zone: null, city: 'Encinitas', region: 'CA', status: 'published', is_cancelled: false, removed_at: null, space_id: 's' }

describe('My events (LIVE-4751)', () => {
  beforeEach(() => { state.rows = {}; state.logged = [] })

  it('asks only for columns a member may read, so the lists fill', async () => {
    state.rows = { event_rsvps: [{ event: row }], events: [row] }
    const mine = await loadMyEvents('me', [{ id: 's', name: 'Studio', slug: 'studio' }])
    expect(mine.going).toMatchObject([{ slug: 'walk', location: 'Encinitas, CA' }])
    expect(mine.hosting).toHaveLength(1)
    expect(mine.spaces[0].events).toHaveLength(1)
    expect(state.logged).toEqual([])
  })
})
