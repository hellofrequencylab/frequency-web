// What a move to a lower plan must leave alone (Path B decisions 2026-12-21, answer 7): a member's
// stamp balance and earned rewards at a Space stay theirs, an earned reward can still be handed out
// at the counter, and the program the Space already runs keeps running. Only new growth stops: the
// Space cannot switch a program ON, and cannot take a new hunt live (./hunt-go-live.test.ts).
// The Space here was on Business when everything below was earned, and is on the free plan now.
// Issued member cards are covered where they live: lib/member-cards/store.test.ts runs every card
// read, tap and switch with the holder on the free tier.
import { beforeEach, describe, expect, it, vi } from 'vitest'

type Row = Record<string, unknown>
const h = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, unknown>[]>, waived: false, writes: [] as string[] }))

vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => ({ id: 'owner', webRole: 'none' }) }))
vi.mock('@/lib/spaces/store', () => ({ getSpaceById: async (id: string) => ({ id, plan: 'free' }) }))
vi.mock('@/lib/spaces/entitlements', () => ({ getSpaceCapabilities: async () => ({ canEditProfile: true }) }))
vi.mock('@/lib/pricing/space-allowance', () => ({ spaceLimitsWaived: async () => h.waived }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from(table: string) {
      const filters: ((r: Row) => boolean)[] = []
      let patch: Row | null = null
      let upsert: Row | null = null
      const rows = () => (h.tables[table] ??= [])
      const run = () => {
        if (upsert) {
          h.writes.push(table + ':upsert')
          const at = rows().findIndex((r) => r.space_id === upsert!.space_id)
          if (at >= 0) Object.assign(rows()[at]!, upsert)
          else rows().push({ ...upsert })
          return { data: [rows().find((r) => r.space_id === upsert!.space_id)!], error: null }
        }
        const hit = rows().filter((r) => filters.every((f) => f(r)))
        if (patch) {
          h.writes.push(table + ':update')
          for (const r of hit) Object.assign(r, patch)
        }
        return { data: hit.map((r) => ({ ...r })), error: null }
      }
      const q: Record<string, unknown> = {}
      q.select = () => q
      q.order = () => q
      q.limit = () => q
      q.eq = (c: string, v: unknown) => (filters.push((r) => r[c] === v), q)
      q.in = (c: string, v: unknown[]) => (filters.push((r) => v.includes(r[c])), q)
      q.is = (c: string, v: unknown) => (filters.push((r) => (r[c] ?? null) === v), q)
      q.update = (p: Row) => ((patch = p), q)
      q.upsert = (p: Row) => ((upsert = p), q)
      q.maybeSingle = async () => {
        const out = run()
        return { data: out.data[0] ?? null, error: null }
      }
      q.then = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => Promise.resolve(run()).then(res, rej)
      return q
    },
  }),
}))

import { listMyLoyaltyCards, loyaltyEligibility, writeLoyaltyProgram, writeRewardHandedOut } from './store'

const SPACE = 'space-1'
const programInput = (status: 'on' | 'off') => ({
  status, stampsRequired: 6, welcomeStamps: 0, rewardTitle: 'Free coffee', rewardValueCents: 500, rewardNote: null, geofence: false, surpriseOdds: 0 as const,
})

beforeEach(() => {
  h.waived = false
  h.writes = []
  h.tables = {
    spaces: [{ id: SPACE, slug: 'corner', name: 'The Corner', brand_name: null, plan: 'free' }],
    space_loyalty_programs: [{
      space_id: SPACE, status: 'on', stamps_required: 6, welcome_stamps: 0, reward_title: 'Free coffee',
      reward_value_cents: 500, reward_note: null, geofence: false, surprise_odds: 0,
    }],
    loyalty_stamps: [1, 2, 3, 4].map((n) => ({ profile_id: 'member-1', space_id: SPACE, reward_id: null, kind: 'visit', visit_day: '2026-11-0' + n })),
    loyalty_rewards: [{
      id: 'reward-1', profile_id: 'member-1', space_id: SPACE, code: 'K7Q2MX', reward_title: 'Free coffee',
      reward_value_cents: 500, earned_at: '2026-11-01T00:00:00Z', redeemed_at: null, redeemed_by: null,
    }],
  }
})

describe('after a Space moves from Business to the free plan', () => {
  it('the Space is below the Regulars plan floor', async () => {
    expect(await loyaltyEligibility({ id: SPACE, plan: 'free' } as never)).toBe('plan')
  })

  it("the member's card still shows every stamp and the reward they earned", async () => {
    const [card] = await listMyLoyaltyCards('member-1')
    expect(card).toMatchObject({ spaceId: SPACE, stamps: 4, required: 6, rewardTitle: 'Free coffee' })
    expect(card!.openRewards.map((r) => r.code)).toEqual(['K7Q2MX'])
  })

  it('the earned reward can still be handed out at the counter, once', async () => {
    expect(await writeRewardHandedOut(SPACE, 'K7Q2MX')).toBe('done')
    expect(await writeRewardHandedOut(SPACE, 'K7Q2MX')).toBe('already')
    expect(h.tables.loyalty_rewards![0]!.redeemed_by).toBe('owner')
  })

  it('reading the card or handing out a reward never rewrites a balance or the program', async () => {
    await listMyLoyaltyCards('member-1')
    await writeRewardHandedOut(SPACE, 'K7Q2MX')
    expect(h.writes).toEqual(['loyalty_rewards:update'])
    expect(h.tables.loyalty_stamps).toHaveLength(4)
    expect(h.tables.space_loyalty_programs![0]!.status).toBe('on')
  })

  it('only growth stops: the program cannot be switched ON from here, and the refusal changes nothing', async () => {
    expect(await writeLoyaltyProgram(SPACE, programInput('on'))).toBeNull()
    expect(h.writes).toEqual([])
    expect(h.tables.space_loyalty_programs![0]!.status).toBe('on')
  })

  it('the owner can still switch the program off, which never deletes a stamp or a reward', async () => {
    expect((await writeLoyaltyProgram(SPACE, programInput('off')))?.status).toBe('off')
    expect(h.tables.loyalty_stamps).toHaveLength(4)
    const [card] = await listMyLoyaltyCards('member-1')
    // The card stays on the member's list for as long as a reward is waiting.
    expect(card!.openRewards).toHaveLength(1)
  })

  it('a Space staff waived keeps the program switch', async () => {
    h.waived = true
    expect((await writeLoyaltyProgram(SPACE, programInput('on')))?.status).toBe('on')
  })
})
