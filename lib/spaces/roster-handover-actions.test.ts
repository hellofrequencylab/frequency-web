import { beforeEach, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  caller: 'owner' as string | null,
  manages: true,
  status: 'active',
  fail: '',
  filters: [] as unknown[][],
  counts: { crm_tasks: 3, space_bookings: 0, space_calendar_private_feeds: 1 } as Record<string, number>,
}))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => state.caller }))
vi.mock('@/lib/spaces/store', () => ({ getSpaceById: async (id: string) => ({ id, slug: 'studio', status: state.status }) }))
vi.mock('@/lib/spaces/entitlements', () => ({ getSpaceCapabilities: async () => ({ canManageMembers: state.manages }) }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      const note = (...f: unknown[]) => { state.filters.push([table, ...f]); return q }
      const q = {
        select: () => q, eq: note, in: note, gt: () => q, is: note,
        then: (done: (r: unknown) => void) => done(state.fail === table ? { count: null, error: {} } : { count: state.counts[table], error: null }),
      }
      return q
    },
  }),
}))

import { getTeamHandover } from './roster-handover-actions'

beforeEach(() => Object.assign(state, { caller: 'owner', manages: true, status: 'active', fail: '', filters: [] }))

it('counts what the chosen people hold in this Space only', async () => {
  expect(await getTeamHandover('s1', ['ana', 'bo'])).toEqual({
    data: { slug: 'studio', openTodos: 3, upcomingBookings: 0, calendarLink: true },
  })
  for (const table of Object.keys(state.counts)) expect(state.filters).toContainEqual([table, 'space_id', 's1'])
  expect(state.filters).toContainEqual(['crm_tasks', 'assignee_profile_id', ['ana', 'bo']])
  expect(state.filters).toContainEqual(['space_bookings', 'host_profile_id', ['ana', 'bo']])
  expect(state.filters).toContainEqual(['space_calendar_private_feeds', 'revoked_at', null])
})

it('reports a failed count as unknown, never as nothing to hand over', async () => {
  state.fail = 'crm_tasks'
  expect(await getTeamHandover('s1', ['ana'])).toMatchObject({ data: { openTodos: null, upcomingBookings: 0 } })
  state.fail = 'space_bookings'
  expect(await getTeamHandover('s1', ['ana'])).toMatchObject({ data: { openTodos: 3, upcomingBookings: null } })
})

it('refuses a signed-out caller, someone who cannot manage the team, a closed Space and a bad list', async () => {
  state.caller = null
  expect(await getTeamHandover('s1', ['ana'])).toHaveProperty('error')
  state.caller = 'editor'
  state.manages = false
  expect(await getTeamHandover('s1', ['ana'])).toHaveProperty('error')
  Object.assign(state, { manages: true, status: 'suspended' })
  expect(await getTeamHandover('s1', ['ana'])).toHaveProperty('error')
  state.status = 'active'
  expect(await getTeamHandover('s1', [])).toHaveProperty('error')
  expect(state.filters).toEqual([])
})
