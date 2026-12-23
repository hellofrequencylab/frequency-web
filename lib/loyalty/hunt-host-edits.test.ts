// LIVE-4802. The host can change a Regulars hunt until members are playing it, an invited Space can leave until then,
// and the people who run an invited Space hear about it. Real store and actions over in-memory rows.
import { beforeEach, describe, expect, it, vi } from 'vitest'

type Row = Record<string, unknown>
const h = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  runs: ['host', 'cafe'] as string[],
  me: 'hana',
  /** Runs once, after the status was read and before the write lands. */
  beforeWrite: null as null | (() => void),
  route: vi.fn(async (..._a: unknown[]) => ({ enqueuedCount: 1 })),
}))
const SPACES: Record<string, Row> = {
  host: { id: 'host', slug: 'host', name: 'Host Hall', status: 'active' },
  cafe: { id: 'cafe', slug: 'cafe', name: 'Corner Cafe', status: 'active' },
  shop: { id: 'shop', slug: 'shop', name: 'Print Shop', status: 'active' },
}
vi.mock('@/lib/spaces/store', () => ({ getSpaceBySlug: async (slug: string) => SPACES[slug] ?? null, getSpaceById: async (id: string) => SPACES[id] ?? null }))
vi.mock('@/lib/pricing/settings', () => ({ featureGatesLive: async () => false }))
vi.mock('@/lib/spaces/counted-meters', () => ({ checkLoyaltyCampaignMeter: async () => ({ ok: true }) }))
vi.mock('@/lib/spaces/collaborations', () => ({ listSpaceCollaborationApprovers: async (id: string) => [`${id}-owner`, `${id}-admin`, h.me] }))
vi.mock('@/lib/notifications/router', () => ({ routeNotification: h.route }))
vi.mock('./store', () => ({
  loyaltyOwnerGate: async (id: string) => (h.runs.includes(id) ? { space: SPACES[id], callerId: h.me } : null),
  loyaltyEligibility: async () => null,
}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from(table: string) {
      const tests: ((r: Row) => boolean)[] = []
      let op: null | ((hit: Row[]) => Row[]) = null
      const all = () => (h.tables[table] ??= [])
      const settle = () => {
        if (op && h.beforeWrite) { const f = h.beforeWrite; h.beforeWrite = null; f() }
        const hit = all().filter((r) => tests.every((t) => t(r)))
        return op ? op(hit) : hit
      }
      const q: Record<string, unknown> = {}
      Object.assign(q, {
        select: () => q,
        order: () => q,
        eq: (k: string, v: unknown) => (tests.push((r) => r[k] === v), q),
        neq: (k: string, v: unknown) => (tests.push((r) => r[k] !== v), q),
        in: (k: string, v: unknown[]) => (tests.push((r) => v.includes(r[k])), q),
        update: (patch: Row) => ((op = (hit) => hit.map((r) => Object.assign(r, patch))), q),
        delete: () => ((op = (hit) => { h.tables[table] = all().filter((r) => !hit.includes(r)); return hit }), q),
        insert: (row: Row) => ((op = () => { all().push(row); return [row] }), q),
        maybeSingle: async () => ({ data: settle()[0] ?? null, error: null }),
        then: (done: (v: unknown) => unknown) => { const rows = settle(); return Promise.resolve({ data: rows, count: rows.length, error: null }).then(done) },
      })
      return q
    },
  }),
}))
import { answerHuntInvite, deleteHunt, editHunt, inviteHuntStop, removeHuntStop } from './hunt-actions'

const hunt = () => h.tables.loyalty_hunts[0]
const stop = (id: string) => h.tables.loyalty_hunt_stops.find((s) => s.space_id === id)
const input = { title: 'Harbor Passport', startsOn: '2027-01-01', endsOn: '2027-02-01', rewardTitle: 'A tote', rewardValueCents: 2500 }

beforeEach(() => {
  h.runs = ['host', 'cafe']
  h.me = 'hana'
  h.beforeWrite = null
  h.route.mockReset().mockResolvedValue({ enqueuedCount: 1 })
  h.tables = {
    loyalty_hunts: [{ id: 'hunt', host_space_id: 'host', title: 'Main Street', status: 'draft' }],
    loyalty_hunt_stops: [
      { hunt_id: 'hunt', space_id: 'host', status: 'accepted' },
      { hunt_id: 'hunt', space_id: 'cafe', status: 'accepted' },
    ],
    space_loyalty_programs: [{ space_id: 'shop', status: 'on' }],
  }
})

describe('the host and a draft', () => {
  it('edits it, with the same input rules as a new hunt', async () => {
    expect(await editHunt('host', 'hunt', { ...input, endsOn: '2027-01-03' })).toEqual({ error: 'A hunt runs two to ten weeks.' })
    expect(await editHunt('host', 'hunt', input)).not.toHaveProperty('error')
    expect(hunt()).toMatchObject({ title: 'Harbor Passport', ends_on: '2027-02-01', reward_value_cents: 2500, status: 'draft' })
  })
  it('deletes it', async () => {
    expect(await deleteHunt('host', 'hunt')).not.toHaveProperty('error')
    expect(h.tables.loyalty_hunts).toEqual([])
  })
  it('takes a stop off, but never its own', async () => {
    expect(await removeHuntStop('host', 'hunt', 'cafe')).not.toHaveProperty('error')
    expect(stop('cafe')).toBeUndefined()
    expect(await removeHuntStop('host', 'hunt', 'host')).toHaveProperty('error')
    expect(stop('host')).toBeDefined()
  })
})

describe('once it is live or over', () => {
  it.each(['live', 'ended'])('refuses to edit or delete a %s hunt, with a reason', async (status) => {
    hunt().status = status
    for (const result of [await editHunt('host', 'hunt', input), await deleteHunt('host', 'hunt')]) {
      expect(result).toEqual({ error: expect.stringMatching(/stays as it/) })
    }
    expect(hunt().title).toBe('Main Street')
  })
  it('a hunt taken live in another tab is not deleted under its players', async () => {
    h.beforeWrite = () => { hunt().status = 'live' }
    expect(await deleteHunt('host', 'hunt')).toHaveProperty('error')
    expect(h.tables.loyalty_hunts).toHaveLength(1)
  })
  it('keeps a stop members are collecting, and still withdraws an invite nobody answered', async () => {
    hunt().status = 'live'
    h.tables.loyalty_hunt_stops.push({ hunt_id: 'hunt', space_id: 'shop', status: 'invited' })
    expect(await removeHuntStop('host', 'hunt', 'cafe')).toEqual({ error: 'Members are already collecting this stop, so it stays until the hunt ends.' })
    expect(await removeHuntStop('host', 'hunt', 'shop')).not.toHaveProperty('error')
    expect(h.tables.loyalty_hunt_stops.map((s) => s.space_id)).toEqual(['host', 'cafe'])
  })
})

describe('the invited Space', () => {
  it('leaves a draft it had joined', async () => {
    expect(await answerHuntInvite('cafe', 'hunt', false)).not.toHaveProperty('error')
    expect(stop('cafe')?.status).toBe('declined')
  })
  it('stays on a live hunt, and may still turn down an invite to one', async () => {
    hunt().status = 'live'
    expect(await answerHuntInvite('cafe', 'hunt', false)).toEqual({ error: expect.stringMatching(/members are collecting your stop/) })
    expect(stop('cafe')?.status).toBe('accepted')
    stop('cafe')!.status = 'invited'
    expect(await answerHuntInvite('cafe', 'hunt', false)).not.toHaveProperty('error')
  })
  it('cannot answer for the host, or once the hunt is over', async () => {
    expect(await answerHuntInvite('host', 'hunt', false)).toHaveProperty('error')
    expect(stop('host')?.status).toBe('accepted')
    hunt().status = 'ended'
    expect(await answerHuntInvite('cafe', 'hunt', false)).toHaveProperty('error')
  })
})

it('refuses everyone who does not run the hosting Space', async () => {
  // A Space on the hunt is not its host, and a stranger runs neither.
  for (const space of ['cafe', 'shop']) {
    expect(await editHunt(space, 'hunt', input)).toEqual({ error: 'Could not save the hunt.' })
    expect(await deleteHunt(space, 'hunt')).toEqual({ error: 'Could not delete the hunt.' })
    expect(await removeHuntStop(space, 'hunt', 'cafe')).toEqual({ error: 'Could not take that Space off.' })
  }
  expect(await answerHuntInvite('shop', 'hunt', true)).toHaveProperty('error')
  expect(hunt().title).toBe('Main Street')
  expect(h.tables.loyalty_hunt_stops).toHaveLength(2)
})

describe('being invited', () => {
  it('tells the people who run that Space, never the person who sent it', async () => {
    expect(await inviteHuntStop('host', 'hunt', 'shop')).toEqual({ data: 'done' })
    expect(h.route.mock.calls.map((c) => c[1])).toEqual(['shop-owner', 'shop-admin'].map((profileId) => ({ profileId, subject: { subjectType: 'space', subjectId: 'shop' } })))
    expect(h.route.mock.calls[0]).toEqual(['hunt.invite', expect.anything(), expect.objectContaining({
      spaceId: 'shop',
      body: 'Host Hall asked Print Shop to be a stop on "Main Street". Say yes or no from your Check-in panel.',
      url: '/spaces/shop/settings/offerings?tab=checkin',
    })])
  })
  it('keeps the invite when the notice fails, and sends nothing for a refused one', async () => {
    expect(await inviteHuntStop('host', 'hunt', 'nowhere')).toHaveProperty('error')
    expect(h.route).not.toHaveBeenCalled()
    vi.spyOn(console, 'error').mockImplementationOnce(() => {})
    h.route.mockRejectedValueOnce(new Error('queue down'))
    expect(await inviteHuntStop('host', 'hunt', 'shop')).toEqual({ data: 'done' })
    expect(stop('shop')?.status).toBe('invited')
  })
})
