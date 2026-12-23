import { beforeEach, describe, expect, it, vi } from 'vitest'

// LIVE-4808. A Space delete cascades away the rows that link it to Stripe, so it is refused while anything is still
// being paid, and a client website leaves its Network's bill before its row goes.

type Result = { data?: unknown; count?: number | null; error: { message: string } | null }
const state = vi.hoisted(() => ({
  space: {} as Record<string, unknown> | null,
  members: { count: 0, error: null } as { count: number | null; error: { message: string } | null },
  guests: { count: 0, error: null } as { count: number | null; error: { message: string } | null },
  tickets: 0 as number | null,
  release: {} as Record<string, unknown>,
  deleteError: null as { message: string } | null,
  log: [] as string[],
  circles: [] as { id: string }[],
  hides: true,
}))

vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => ({ id: 'owner', webRole: 'none' }), getMyProfileId: async () => 'owner' }))
vi.mock('next/cache', () => ({ revalidatePath: () => undefined }))
vi.mock('@/lib/events/deletion', () => ({ countSpaceTicketsHoldingMoney: async () => state.tickets }))
vi.mock('@/lib/collective/client-site-billing', () => ({
  releaseClientSiteForDelete: async (network: string, site: string) => { state.log.push(`release ${network} ${site}`); return state.release },
  restoreClientSite: async (network: string, site: string) => { state.log.push(`restore ${network} ${site}`) },
}))
vi.mock('@/lib/audience/read-every-row', () => ({ readEveryRow: async () => state.circles }))
vi.mock('@/lib/circles/post-audience', () => ({
  hidePostsOfClosedCircles: async (_db: unknown, ids: string[]) => { if (ids.length) state.log.push(`hide ${ids}`); return state.hides ? { circleIds: ids, at: 'now' } : null },
  showPostsAgain: async (_db: unknown, h: { circleIds: string[] }) => { if (h.circleIds.length) state.log.push(`show ${h.circleIds}`) },
}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      let deleting = false
      const answer = (): Result => {
        if (table === 'space_memberships') return state.members
        if (table === 'space_guest_memberships') return state.guests
        if (deleting) { state.log.push('delete'); return { error: state.deleteError } }
        return { data: state.space, error: null }
      }
      const q: Record<string, unknown> = {
        delete: () => { deleting = true; return q },
        maybeSingle: async () => answer(),
        then: (done: (r: Result) => unknown) => Promise.resolve(answer()).then(done),
      }
      for (const step of ['select', 'eq', 'neq', 'not', 'is']) q[step] = () => q
      return q
    },
  }),
}))

import { deleteSpace } from './provision'

beforeEach(() => {
  state.space = { id: 's1', type: 'business', owner_profile_id: 'owner', stripe_subscription_id: null, reseller_network_id: null }
  state.members = { count: 0, error: null }
  state.guests = { count: 0, error: null }
  state.tickets = 0
  state.release = { data: undefined }
  state.deleteError = null
  state.log = []
  state.circles = []
  state.hides = true
})

describe('deleteSpace while money is still moving', () => {
  it('deletes a Space nobody pays', async () => {
    expect(await deleteSpace('s1')).toEqual({})
    expect(state.log).toEqual(['delete'])
  })

  it.each([
    ['a live plan', () => { state.space!.stripe_subscription_id = 'sub_1' }, /Plan and billing/],
    ['a paid member', () => { state.members.count = 2 }, /the 2 paid memberships/],
    ['an unclaimed website guest', () => { state.guests.count = 1 }, /1 person pays/],
    ['paid tickets', () => { state.tickets = 3 }, /refunds all 3 tickets/],
  ])('refuses for %s and says what to end first', async (_name, arrange, sentence) => {
    arrange()
    expect((await deleteSpace('s1')).error).toMatch(sentence)
    expect(state.log).toEqual([])
  })

  it.each([
    ['memberships', () => { state.members = { count: null, error: { message: 'down' } } }],
    ['guest memberships', () => { state.guests = { count: null, error: { message: 'down' } } }],
    ['tickets', () => { state.tickets = null }],
  ])('refuses when the %s cannot be read', async (_name, arrange) => {
    arrange()
    expect((await deleteSpace('s1')).error).toMatch(/could not check/)
    expect(state.log).toEqual([])
  })
})

describe('deleteSpace on a client website', () => {
  beforeEach(() => { state.space!.reseller_network_id = 'net' })

  it('takes the site off the Network bill, then deletes', async () => {
    expect(await deleteSpace('s1')).toEqual({})
    expect(state.log).toEqual(['release net s1', 'delete'])
  })

  it('deletes nothing when the bill cannot change', async () => {
    state.release = { error: 'Bill refused.' }
    expect(await deleteSpace('s1')).toEqual({ error: 'Bill refused.' })
    expect(state.log).toEqual(['release net s1'])
  })

  it('puts the site back on its Network when the delete fails', async () => {
    state.deleteError = { message: 'down' }
    expect((await deleteSpace('s1')).error).toBeTruthy()
    expect(state.log).toEqual(['release net s1', 'delete', 'restore net s1'])
  })
})

describe('deleteSpace with closed Circles', () => {
  beforeEach(() => { state.circles = [{ id: 'c1' }] })

  it('hides their private posts before the Circles cascade away', async () => {
    expect(await deleteSpace('s1')).toEqual({})
    expect(state.log).toEqual(['hide c1', 'delete'])
  })
  it('deletes nothing when they cannot be hidden', async () => {
    state.hides = false
    expect((await deleteSpace('s1')).error).toMatch(/private/)
    expect(state.log).toEqual(['hide c1'])
  })
  it('shows them again when the delete fails', async () => {
    state.deleteError = { message: 'down' }
    await deleteSpace('s1')
    expect(state.log).toEqual(['hide c1', 'delete', 'show c1'])
  })
})
