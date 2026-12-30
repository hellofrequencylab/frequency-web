import { beforeEach, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { ReturnVisits } from './return-visits'

const fx = vi.hoisted(() => ({
  status: 'active', caller: 'owner', events: true, regulars: true,
  reads: [] as string[], filters: [] as unknown[][], fail: '',
}))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => ({ id: fx.caller }) }))
vi.mock('@/lib/spaces/store', () => ({ getSpaceById: async () => ({ id: 'space', ownerProfileId: 'owner', status: fx.status, timeZone: 'America/Los_Angeles' }) }))
vi.mock('@/lib/spaces/functions', () => ({ spaceFunctionAccess: (_space: unknown, feature: string) => feature === 'events' && fx.events }))
vi.mock('@/lib/spaces/entitlements', () => ({ getSpaceCapabilities: async () => ({ canEditProfile: true, role: 'owner' }) }))
vi.mock('@/lib/loyalty/store', () => ({ loyaltyEnabled: () => fx.regulars, loyaltyOwnerGate: async () => true }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({
  from: (table: string) => {
    fx.reads.push(table)
    const filter = (...args: unknown[]) => { fx.filters.push([table, ...args]); return q }
    const q = {
      select: filter, eq: filter, gte: filter, lt: filter, not: filter, is: filter, in: filter, or: filter,
      limit: async () => {
        if (table === fx.fail) throw new Error('offline')
        const source: Record<string, unknown[]> = {
          engagement_events: ['owner', 'private', 'visitor', null, 'private', 'owner', null].map((actor_profile_id, i) =>
            ({ id: String(i), created_at: i < 4 ? '2026-12-06' : '2026-12-07', actor_profile_id })),
          loyalty_stamps: [{ id: '1', profile_id: 'private', visit_day: '2026-12-06' }],
          event_rsvps: [{ id: '2', profile_id: 'other', attended_at: '2026-12-07T02:00Z' },
            { id: '3', profile_id: 'private', attended_at: '2026-12-08T01:30Z' }],
          event_tickets: [{ id: '4', buyer_profile_id: 'other', attended_at: '2026-12-06T23:30Z' }],
        }
        return { data: source[table], count: source[table].length, error: null }
      },
    }
    return q
  },
}) }))
const render = async () => renderToStaticMarkup(await ReturnVisits({
  spaceId: 'space', from: '2026-12-01', until: '2026-12-15', days: 14,
}))

beforeEach(() => Object.assign(fx, { status: 'active', caller: 'owner', events: true, regulars: true, fail: '', filters: [], reads: [] }))
it('counts repeat page visitors and deduplicates check-ins across local days without a QR scan', async () => {
  const html = await render()
  expect(html.match(/1 of 2 returned on another day/g)).toHaveLength(2)
  expect(html).not.toContain('private')
  expect(fx.reads).not.toContain('qr_scans')
  expect(fx.filters).toContainEqual(['engagement_events', 'context->>spaceId', 'space'])
  expect(fx.filters).toContainEqual(['loyalty_stamps', 'space_id', 'space'])
  for (const table of ['event_tickets', 'event_rsvps']) {
    expect(fx.filters).toContainEqual([table, 'events.host_space_id', 'space'])
    expect(fx.filters).toContainEqual([table, 'attended_at', '2026-12-01'])
    expect(fx.filters).toContainEqual([table, 'attended_at', '2026-12-15'])
  }
  expect(fx.filters).toContainEqual(['event_tickets', 'refunded_at', null])
  expect(fx.filters).toContainEqual(['event_rsvps', 'from_ticket_id', null])
})
it('does not read visits for delegated staff, suspended Spaces or unavailable event tools', async () => {
  fx.caller = 'editor'
  expect(await render()).toBe('')
  fx.caller = 'owner'
  fx.status = 'suspended'
  expect(await render()).toBe('')
  expect(fx.reads).toEqual([])
  fx.status = 'active'
  fx.events = false
  expect(await render()).not.toContain('Check-ins')
  expect(fx.reads).toEqual(['engagement_events'])
})
it('marks a missing source unavailable, keeping valid figures for the other section', async () => {
  fx.fail = 'event_tickets'
  fx.regulars = false
  const html = await render()
  expect(html).toContain('1 of 2 returned')
  expect(html).toContain('A complete count is unavailable')
  expect(fx.reads).not.toContain('loyalty_stamps')
})
