// The planner meters at their counting call sites (Path B decisions 2026-12-21, answers 3, 5 and 9).
//
// These run the REAL meter seam (lib/pricing/space-allowance.ts) and the real plan table over an
// in-memory stand-in for the service-role client, so a row count, a plan label and a refusal are
// joined the way production joins them. The stand-in answers any table it was not told about with an
// empty result, so a read the seam gains later does not break these.
//
// For each meter: under the cap passes, at the cap the next write is refused with a sentence that
// names the next step, a Space already over keeps everything, a failed read grants, limits not live
// grants without counting, and a repeat of the same write is not counted twice. The count and the
// write under one lock are proven on real PostgreSQL in test/local-db/space_reward_notices.py.
import { beforeEach, describe, expect, it, vi } from 'vitest'

type Filter = [op: string, ...args: unknown[]]
const db = vi.hoisted(() => ({
  live: true,
  space: { type: 'business', plan: 'business', limits_waived: false } as Record<string, unknown> | null,
  counts: {} as Record<string, number>,
  rows: {} as Record<string, unknown[]>,
  failing: new Set<string>(),
  reads: [] as { table: string; filters: Filter[] }[],
  writes: [] as { table: string; op: string }[],
  rpcs: [] as { fn: string; args: Record<string, unknown> }[],
  rpcAnswer: {} as Record<string, { data: unknown; error: { code?: string; message?: string } | null }>,
  rpcThrows: false,
}))

vi.mock('@/lib/pricing/settings', () => ({ featureGatesLive: async () => db.live }))
vi.mock('@/lib/collective/member-spaces-store', () => ({
  inheritedSpacePlan: async (_id: string, plan: string | null) => plan ?? 'free',
}))
vi.mock('@/lib/pricing/member-leadership', () => ({ memberWithinLeadershipAllowance: async () => true }))
vi.mock('@/lib/events/host-space', () => ({ resolveHostingSpaceIdFromRow: async () => null }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from(table: string) {
      const q = { table, filters: [] as Filter[] }
      db.reads.push(q)
      const chain: Record<string, unknown> = {}
      for (const op of ['select', 'eq', 'in', 'gte', 'is', 'neq', 'or', 'not', 'limit', 'order']) {
        chain[op] = (...args: unknown[]) => (q.filters.push([op, ...args]), chain)
      }
      for (const op of ['insert', 'update', 'upsert', 'delete']) {
        chain[op] = () => (db.writes.push({ table, op }), chain)
      }
      const answer = () => {
        if (db.failing.has(table)) return { data: null, count: null, error: { message: 'offline' } }
        return { data: db.rows[table] ?? [], count: db.counts[table] ?? 0, error: null }
      }
      chain.maybeSingle = async () =>
        db.failing.has(table) ? { data: null, error: { message: 'offline' } } : { data: table === 'spaces' ? db.space : null, error: null }
      chain.then = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => Promise.resolve(answer()).then(res, rej)
      return chain
    },
    rpc(fn: string, args: Record<string, unknown>) {
      if (db.rpcThrows) throw new Error('rpc offline')
      db.rpcs.push({ fn, args })
      return Promise.resolve(db.rpcAnswer[fn] ?? { data: null, error: null })
    },
  }),
}))

import {
  acceptRewardNotice,
  checkLoyaltyCampaignMeter,
  checkProgramCohortMeter,
  checkScheduledRedirectMeter,
  monthStartIso,
  REWARD_NOTICES_FULL_MESSAGE,
} from './counted-meters'

const SPACE = '00000000-0000-4000-8000-000000000011'
const plan = (p: string) => (db.space = { type: p === 'root' ? 'root' : 'business', plan: p === 'root' ? null : p, limits_waived: false })
const counted = (table: string) => db.reads.filter((r) => r.table === table)

beforeEach(() => {
  db.live = true
  plan('business')
  db.counts = {}
  db.rows = {}
  db.failing = new Set()
  db.reads = []
  db.writes = []
  db.rpcs = []
  db.rpcAnswer = {}
  db.rpcThrows = false
})

/** Every refusal is one or more plain sentences with a way forward, and no dash doing a comma's work. */
function readsAsANextStep(error: string) {
  expect(error).not.toMatch(/[–—]/)
  expect(error).toMatch(/\.$/)
  expect(error).toMatch(/see plans|Clear one|End one|next month|When one finishes|Upgrade/i)
}

// One table drives the four head-count meters through the same six questions.
const METERS = [
  {
    name: 'scheduled redirects',
    key: 'space_qr_scheduled_redirects',
    table: 'qr_codes',
    cap: 1,
    check: () => checkScheduledRedirectMeter(SPACE),
    hold: (n: number) => (db.counts.qr_codes = n),
  },
  {
    name: 'active cohorts',
    key: 'space_program_cohorts',
    table: 'journey_runs',
    cap: 1,
    check: () => checkProgramCohortMeter(SPACE),
    hold: (n: number) => {
      db.rows.circles = [{ id: 'circle-1' }, { id: 'circle-2' }]
      db.counts.journey_runs = n
    },
  },
  {
    name: 'live loyalty campaigns',
    key: 'space_loyalty_campaigns',
    table: 'loyalty_hunts',
    cap: 1,
    check: () => checkLoyaltyCampaignMeter(SPACE),
    hold: (n: number) => (db.counts.loyalty_hunts = n),
  },
] as const

describe.each(METERS)('$name ($key)', (m) => {
  it('under the cap the write passes', async () => {
    m.hold(m.cap - 1)
    expect(await m.check()).toEqual({ ok: true })
  })

  it('at the cap the next write is refused with a sentence that names the next step', async () => {
    m.hold(m.cap)
    const res = await m.check()
    expect(res.ok).toBe(false)
    if (!res.ok) readsAsANextStep(res.error)
  })

  it('a Space already over the number keeps everything: it is refused more, and nothing is changed or removed', async () => {
    m.hold(m.cap + 6)
    expect((await m.check()).ok).toBe(false)
    expect(db.writes).toEqual([])
  })

  it('a higher plan has room where Business is full', async () => {
    m.hold(m.cap)
    plan('collective')
    expect(await m.check()).toEqual({ ok: true })
  })

  it('a failed count grants', async () => {
    m.hold(m.cap + 6)
    db.failing.add(m.table)
    expect(await m.check()).toEqual({ ok: true })
  })

  it('a Space row that cannot be read grants', async () => {
    m.hold(m.cap + 6)
    db.failing.add('spaces')
    expect(await m.check()).toEqual({ ok: true })
  })

  it('before the limits are live nothing is counted and the write passes', async () => {
    db.live = false
    m.hold(m.cap + 6)
    expect(await m.check()).toEqual({ ok: true })
    expect(counted(m.table)).toEqual([])
  })

  it('the platform root hub and a Space staff waived are never refused', async () => {
    m.hold(m.cap + 6)
    plan('root')
    expect(await m.check()).toEqual({ ok: true })
    plan('business')
    db.space!.limits_waived = true
    expect(await m.check()).toEqual({ ok: true })
  })
})

describe('what each meter counts', () => {
  it('scheduled redirects: this Space, a switch still ahead, and somewhere to switch to', async () => {
    await checkScheduledRedirectMeter(SPACE)
    const [q] = counted('qr_codes')
    expect(q!.filters).toContainEqual(['eq', 'space_id', SPACE])
    expect(q!.filters.some(([op, col]) => op === 'gte' && col === 'switch_at')).toBe(true)
    expect(q!.filters).toContainEqual(['not', 'alt_target_url', 'is', null])
  })

  it('scheduled redirects: saving a code that already holds a waiting schedule does not count it twice', async () => {
    db.counts.qr_codes = 1 // the one place Business has, held by this very code
    expect((await checkScheduledRedirectMeter(SPACE)).ok).toBe(false)
    expect(await checkScheduledRedirectMeter(SPACE, { alreadyCounted: true })).toEqual({ ok: true })
    // And however often the same save is repeated.
    expect(await checkScheduledRedirectMeter(SPACE, { alreadyCounted: true })).toEqual({ ok: true })
  })

  it('a free Space has no scheduled redirects, like its managed codes, and is told what comes next', async () => {
    plan('free')
    const res = await checkScheduledRedirectMeter(SPACE)
    expect(res.ok).toBe(false)
  })

  it('active cohorts: Runs in progress on the Circles of this Space only', async () => {
    db.rows.circles = [{ id: 'circle-1' }, { id: 'circle-2' }]
    await checkProgramCohortMeter(SPACE)
    expect(counted('circles')[0]!.filters).toContainEqual(['eq', 'space_id', SPACE])
    const [runs] = counted('journey_runs')
    expect(runs!.filters).toContainEqual(['in', 'circle_id', ['circle-1', 'circle-2']])
    expect(runs!.filters).toContainEqual(['eq', 'status', 'active'])
  })

  it('active cohorts: a Space with no Circles has none, and its first Run passes on every plan', async () => {
    db.counts.journey_runs = 9 // would refuse if it were counted without a Circle filter
    for (const p of ['free', 'business', 'collective']) {
      plan(p)
      expect(await checkProgramCohortMeter(SPACE)).toEqual({ ok: true })
    }
    expect(counted('journey_runs')).toEqual([])
  })

  it('a free Space keeps the one Run it can start today', async () => {
    plan('free')
    db.rows.circles = [{ id: 'circle-1' }]
    db.counts.journey_runs = 0
    expect(await checkProgramCohortMeter(SPACE)).toEqual({ ok: true })
    db.counts.journey_runs = 1
    expect((await checkProgramCohortMeter(SPACE)).ok).toBe(false)
  })

  it('live loyalty campaigns: hunts this Space hosts that are live and not past their window', async () => {
    await checkLoyaltyCampaignMeter(SPACE)
    const [q] = counted('loyalty_hunts')
    expect(q!.filters).toContainEqual(['eq', 'host_space_id', SPACE])
    expect(q!.filters).toContainEqual(['eq', 'status', 'live'])
    expect(q!.filters).toContainEqual(['gte', 'ends_on', new Date().toISOString().slice(0, 10)])
  })
})

describe('reward notices a month (space_reward_notices)', () => {
  const KEY = 'loyalty.nudge:member-1:2026-12-21'
  const accept = () => db.rpcs.filter((r) => r.fn === 'space_reward_notice_accept')

  it('under the cap: the notice is accepted in one locked call that carries the cap, the month and the event identity', async () => {
    db.counts.space_reward_notices = 40
    db.rpcAnswer.space_reward_notice_accept = { data: { status: 'accepted', used: 41 }, error: null }
    const res = await acceptRewardNotice(SPACE, KEY)
    expect(res.send).toBe(true)
    expect(accept()).toEqual([
      { fn: 'space_reward_notice_accept', args: { _space: SPACE, _event_key: KEY, _cap: 100, _period_start: monthStartIso().slice(0, 10) } },
    ])
  })

  it('at the cap: nothing is sent, and the owner-facing sentence names the next step', async () => {
    db.counts.space_reward_notices = 100
    db.rpcAnswer.space_reward_notice_accept = { data: { status: 'over_cap', used: 100 }, error: null }
    const res = await acceptRewardNotice(SPACE, KEY)
    expect(res).toMatchObject({ send: false, reason: 'full' })
    readsAsANextStep(REWARD_NOTICES_FULL_MESSAGE)
    // A full month changes nothing else: no card, stamp or reward row is touched.
    expect(db.writes).toEqual([])
  })

  it('a retry with the same event identity sends nothing and counts nothing', async () => {
    db.rpcAnswer.space_reward_notice_accept = { data: { status: 'replayed' }, error: null }
    expect(await acceptRewardNotice(SPACE, KEY)).toMatchObject({ send: false, reason: 'duplicate' })
    expect(db.rpcs.filter((r) => r.fn === 'space_reward_notice_release')).toEqual([])
  })

  it('a notice that then reaches nobody gives its place back', async () => {
    db.rpcAnswer.space_reward_notice_accept = { data: { status: 'accepted', used: 1 }, error: null }
    const res = await acceptRewardNotice(SPACE, KEY)
    if (!res.send) throw new Error('expected to send')
    await res.release()
    expect(db.rpcs.at(-1)).toEqual({ fn: 'space_reward_notice_release', args: { _space: SPACE, _event_key: KEY } })
  })

  it('a Space already over the number this month: the cap handed over is what it holds, so only the next one stops', async () => {
    db.counts.space_reward_notices = 130
    db.rpcAnswer.space_reward_notice_accept = { data: { status: 'over_cap', used: 130 }, error: null }
    expect((await acceptRewardNotice(SPACE, KEY)).send).toBe(false)
    expect(accept()[0]!.args._cap).toBe(130)
  })

  it('a free Space sends none; Collective has five times Business', async () => {
    plan('free')
    db.rpcAnswer.space_reward_notice_accept = { data: { status: 'over_cap', used: 0 }, error: null }
    expect((await acceptRewardNotice(SPACE, KEY)).send).toBe(false)
    expect(accept().at(-1)!.args._cap).toBe(0)
    plan('collective')
    db.rpcAnswer.space_reward_notice_accept = { data: { status: 'accepted', used: 1 }, error: null }
    expect((await acceptRewardNotice(SPACE, KEY)).send).toBe(true)
    expect(accept().at(-1)!.args._cap).toBe(500)
  })

  it('before the limits are live the notice goes out as it always did: no count, no row', async () => {
    db.live = false
    const res = await acceptRewardNotice(SPACE, KEY)
    expect(res.send).toBe(true)
    expect(db.reads).toEqual([])
    expect(db.rpcs).toEqual([])
  })

  it.each([
    ['the count cannot be read', () => db.failing.add('space_reward_notices')],
    ['the Space cannot be read', () => db.failing.add('spaces')],
    ['the locked call answers an error (the migration is not applied)', () => (db.rpcAnswer.space_reward_notice_accept = { data: null, error: { code: 'PGRST202', message: 'no function' } })],
    ['the locked call throws', () => (db.rpcThrows = true)],
    ['the locked call answers something unknown', () => (db.rpcAnswer.space_reward_notice_accept = { data: { status: 'maybe' }, error: null })],
  ])('grants when %s', async (_name, breakIt) => {
    db.counts.space_reward_notices = 5
    breakIt()
    expect((await acceptRewardNotice(SPACE, KEY)).send).toBe(true)
  })

  it('the root hub and a waived Space send without a row', async () => {
    plan('root')
    expect((await acceptRewardNotice(SPACE, KEY)).send).toBe(true)
    plan('business')
    db.space!.limits_waived = true
    expect((await acceptRewardNotice(SPACE, KEY)).send).toBe(true)
    expect(accept()).toEqual([])
  })
})
