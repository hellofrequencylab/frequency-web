import { beforeEach, describe, expect, it, vi } from 'vitest'
const state = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, unknown>[]>, subjects: {} as Record<string, Record<string, unknown>[]> }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (table: string) => {
  let rows = [...(state.tables[table] ?? [])]
  const chain = {
    select: () => chain,
    eq: (key: string, value: unknown) => { rows = rows.filter(row => row[key] === value); return chain },
    in: (key: string, values: unknown[]) => { rows = rows.filter(row => values.includes(row[key])); return chain },
    is: (key: string, value: unknown) => { rows = rows.filter(row => (row[key] ?? null) === value); return chain },
    gte: (key: string, value: string) => { rows = rows.filter(row => String(row[key]) >= value); return chain },
    lt: (key: string, value: string) => { rows = rows.filter(row => String(row[key]) < value); return chain },
    order: () => chain, range: () => chain,
    then: (resolve: (r: unknown) => void) => resolve({ data: rows, error: null }),
  }
  return chain
} }) }))
vi.mock('./cross-listing-store', () => ({ acceptedCrossListingSubjects: async (kind: string, target: string) => state.subjects[`${kind}:${target}`] ?? [] }))
vi.mock('@/lib/calendar/public-month', () => ({ spaceEventRowsToItems: async (rows: { slug: string; title: string; starts_at: string }[]) => rows.map(row => ({ slug: row.slug, title: row.title, dayKey: row.starts_at.slice(0, 10), layer: 'events' })) }))
import { livePartnerSpaceIds } from './partners-live-store'
import { incomingPartnerInvites, loadPartnersCalendarWindow, loadPartnersView } from './partners-store'

const space = (id: string, owner: string, extra: Record<string, unknown> = {}) => ({ id, slug: id, name: id.toUpperCase(), brand_name: null, brand_logo_url: null, owner_profile_id: owner, plan: 'free', status: 'active', visibility: 'network', parent_id: null, type: 'business', ...extra })
const partnership = (id: string, partner: string, status: string, responder: string | null) => ({ id, hub_space_id: 'hub', partner_space_id: partner, status, invited_by: 'hub-owner', responded_by: responder })
const event = (id: string, home: string, extra: Record<string, unknown>) => ({ id, slug: id, title: id, starts_at: '2026-10-20T18:00:00Z', ends_at: null, location: null, time_zone: null, is_cancelled: false, plan_id: null, status: 'published', visibility: 'public', removed_at: null, is_demo: false, space_id: home, scope_id: null, scope_type: null, ...extra })

beforeEach(() => {
  state.tables = {
    spaces: [space('hub', 'hub-owner', { plan: 'collective' }), space('p1', 'ana'), space('p2', 'ben'), space('p3', 'cy'), space('moved', 'new-owner')],
    collective_partners: [partnership('a1', 'p1', 'accepted', 'ana'), partnership('a2', 'p2', 'accepted', 'ben'), partnership('w1', 'p3', 'pending', null), partnership('stale', 'moved', 'accepted', 'old-owner')],
    events: [],
  }
  state.subjects = {
    'circle:hub': [{ id: 'c1', slug: 'c1', name: 'Morning Run', space_id: 'p1' }, { id: 'c9', slug: 'c9', name: 'Elsewhere', space_id: 'outside' }],
    'journey:p2': [{ id: 'j1', slug: 'j1', title: 'Arc', space_id: 'p1' }],
  }
})

describe('livePartnerSpaceIds', () => {
  it('counts accepted partnerships that still match today\'s owners and a live hub', async () => {
    expect([...await livePartnerSpaceIds(['p1', 'p2', 'p3', 'moved', 'hub'])].sort()).toEqual(['p1', 'p2'])
    state.tables.spaces[0].plan = 'business'
    expect((await livePartnerSpaceIds(['p1', 'p2'])).size).toBe(0)
  })
})

describe('loadPartnersView', () => {
  it('lists live partners, pending invites and the listings inside the Collective', async () => {
    const view = (await loadPartnersView('hub'))!
    expect(view.partners.map(p => p.id)).toEqual(['p1', 'p2'])
    expect(view.pending.map(p => p.id)).toEqual(['p3'])
    expect(view.slotsLeft).toBe(10 - 4)
    expect(view.listings.map(l => l.id)).toEqual(['j1', 'c1'])
    expect(view.partners[0].listings.map(l => l.id)).toEqual(['j1', 'c1'])
  })
  it('has no Partners view for a Space that is not a Collective hub', async () => {
    expect(await loadPartnersView('p1')).toBeNull()
  })
})

describe('loadPartnersCalendarWindow', () => {
  it('shows only public events homed at the listing\'s source Space', async () => {
    state.tables.events = [
      event('run', 'p1', { scope_type: 'circle', scope_id: 'c1' }),
      event('hijack', 'p2', { scope_type: 'circle', scope_id: 'c1' }),
      event('arc', 'p1', { plan_id: 'j1' }),
      event('private', 'p1', { scope_type: 'circle', scope_id: 'c1', visibility: 'private' }),
      event('unlisted-subject', 'p1', { scope_type: 'circle', scope_id: 'c-other' }),
    ]
    const view = (await loadPartnersView('hub'))!
    const items = await loadPartnersCalendarWindow(view, '2026-10-01', '2026-11-01')
    expect(items.map(i => i.slug).sort()).toEqual(['arc', 'run'])
    expect(items.every(i => i.sourceLabel === 'P1')).toBe(true)
  })
  it('refuses an unbounded window', async () => {
    await expect(loadPartnersCalendarWindow({ listings: [], names: {} }, '2026-01-01', '2026-12-01')).rejects.toThrow('Invalid calendar window')
  })
})

describe('incomingPartnerInvites', () => {
  it('shows the partner owner a pending invite and a live partnership, never a stale one', async () => {
    expect((await incomingPartnerInvites('p3')).map(i => [i.hubSlug, i.status])).toEqual([['hub', 'pending']])
    expect((await incomingPartnerInvites('p1')).map(i => i.status)).toEqual(['accepted'])
    expect(await incomingPartnerInvites('moved')).toEqual([])
  })
})

it('projects a listing only while both consents hold, leaving the source event untouched', async () => {
  const source = event('run', 'p1', { scope_type: 'circle', scope_id: 'c1' })
  state.tables.events = [source, { ...source, id: 'hidden', slug: 'hidden', visibility: 'unlisted' },
    { ...source, id: 'cancelled', slug: 'cancelled', is_cancelled: true }]
  const approved = state.subjects['circle:hub']
  const visible = async () => {
    const view = (await loadPartnersView('hub'))!
    return (await loadPartnersCalendarWindow(view, '2026-10-01', '2026-11-01')).map(item => item.slug)
  }
  state.subjects['circle:hub'] = []
  expect(await visible()).toEqual([])
  state.subjects['circle:hub'] = approved
  expect(await visible()).toEqual(['run'])
  state.subjects['circle:hub'] = []
  expect(await visible()).toEqual([])
  state.subjects['circle:hub'] = approved
  state.tables.collective_partners[0].status = 'revoked'
  expect(await visible()).toEqual([])
  expect(state.tables.events[0]).toEqual(source)
})

it('drops private hubs, stale invites and invites that become same-owner on both sides', async () => {
  for (const owner of ['cy', 'replacement']) {
    state.tables.spaces[0].owner_profile_id = owner
    if (owner === 'cy') state.tables.collective_partners[2].invited_by = owner
    expect((await loadPartnersView('hub'))?.pending).toEqual([])
    expect(await incomingPartnerInvites('p3')).toEqual([])
  }
  state.tables.spaces[0].owner_profile_id = 'hub-owner'
  state.tables.spaces[0].visibility = 'private'
  expect(await loadPartnersView('hub')).toBeNull()
  expect(await incomingPartnerInvites('p1')).toEqual([])
  expect(await livePartnerSpaceIds(['p1'])).toEqual(new Set())
})

it('isolates two independently owned stops when one partner leaves the simulated trail', async () => {
  // A owns listing visibility only. No Hunt check-ins or Program grants are simulated here.
  state.subjects['circle:hub'] = [
    { id: 'north', slug: 'north', name: 'Sample Studio', space_id: 'p1' },
    { id: 'south', slug: 'south', name: 'Sample Studio West', space_id: 'p2' },
  ]
  state.subjects['journey:p2'] = []
  state.tables.events = [
    event('stop-one', 'p1', { scope_type: 'circle', scope_id: 'north' }),
    event('stop-two', 'p2', { scope_type: 'circle', scope_id: 'south' }),
  ]
  const feed = async () => {
    const view = (await loadPartnersView('hub'))!
    const events = await loadPartnersCalendarWindow(view, '2026-10-01', '2026-11-01')
    return [view.listings.map(row => row.id), events.map(row => row.slug), [...await livePartnerSpaceIds(['p1', 'p2'])]]
  }
  expect(await feed()).toEqual([['north', 'south'], ['stop-one', 'stop-two'], ['p1', 'p2']])
  state.tables.collective_partners[0].status = 'revoked'
  expect(await feed()).toEqual([['south'], ['stop-two'], ['p2']])
  expect(await incomingPartnerInvites('p1')).toEqual([])
  expect(await incomingPartnerInvites('p2')).toHaveLength(1)
  expect(state.tables.events).toHaveLength(2)
})

describe('public events from every partner', () => {
  const visible = async () => {
    const view = (await loadPartnersView('hub'))!
    return loadPartnersCalendarWindow(view, '2026-10-01', '2026-11-01')
  }
  it('combines standalone events, including partners with no listings, and attributed listings once', async () => {
    state.tables.events = [
      event('class', 'p1', { starts_at: '2026-10-02T10:00:00Z' }),
      event('gathering', 'p2', { scope_type: 'space', scope_id: 'p2' }),
      event('listed', 'p1', { scope_type: 'group', scope_id: 'c1', plan_id: 'j1' }),
      event('pending', 'p3', {}), event('former', 'moved', {}), event('other', 'other', {}),
      event('unlisted', 'p1', { visibility: 'unlisted' }), event('deleted', 'p1', { removed_at: '2026-10-01' }),
      event('wrong', 'p2', { scope_type: 'space', scope_id: 'p1' }),
      event('draft', 'p2', { status: 'draft' }), event('cancel', 'p2', { is_cancelled: true }),
      event('hidden', 'p2', { plan_id: 'hidden' }), event('private', 'p2', { visibility: 'private' }),
      event('late', 'p2', { starts_at: '2026-11-01T00:00:00Z' }),
    ]
    expect((await visible()).map(i => [i.slug, i.sourceLabel])).toEqual([
      ['class', 'P1'], ['gathering', 'P2'], ['listed', 'P1'],
    ])
  })
  it('removes standalone events after partner withdrawal, owner changes and suspension', async () => {
    state.tables.events = [event('yoga', 'p2', {})]
    expect((await visible()).map(i => i.slug)).toEqual(['yoga'])
    state.tables.collective_partners[1].status = 'revoked'
    expect(await visible()).toEqual([])
    state.tables.collective_partners[1].status = 'accepted'
    state.tables.spaces[2].owner_profile_id = 'stranger'
    expect(await visible()).toEqual([])
    state.tables.spaces[2].owner_profile_id = 'ben'
    state.tables.spaces[2].status = 'suspended'
    expect(await visible()).toEqual([])
  })
})
