// THE LOCKED COUNT-AND-WRITE, FROM THE APP'S SIDE (lib/journeys/capacity.ts).
//
// The races themselves are proven on real PostgreSQL in test/local-db/journeys_capacity_races.py.
// This file pins what the app does with each answer, and that it falls back to the earlier
// count-then-write when the functions are not installed.
//
// MOCKED: the database call (rpc), the plan rule, and the pricing boundary.
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

type Row = Record<string, unknown>
const t = vi.hoisted(() => ({
  calls: [] as { fn: string; args: Record<string, unknown> }[],
  answer: { data: null as unknown, error: null as { code?: string; message?: string } | null },
  throws: false,
  tables: {} as Record<string, Row[]>,
  gatesLive: true,
  verdict: { enforced: true, effective: 25 as number | null },
  meter: { ok: true } as { ok: true } | { ok: false; error: string },
  rule: { kind: 'counted', cap: 1, spaceId: null, authorId: 'sample-author', message: 'Free spaces publish one Journey.' } as Record<string, unknown>,
  unlocked: { ok: true } as { ok: boolean; message?: string },
}))

function query(table: string) {
  const tests: Array<(r: Row) => boolean> = []
  const rows = () => (t.tables[table] ?? []).filter((r) => tests.every((f) => f(r)))
  const api = {
    select: () => api,
    eq: (c: string, v: unknown) => (tests.push((r) => r[c] === v), api),
    is: (c: string, v: unknown) => (tests.push((r) => (r[c] ?? null) === v), api),
    maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
    then: (resolve: (r: unknown) => unknown) => Promise.resolve({ data: rows(), error: null, count: rows().length }).then(resolve),
  }
  return api
}
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => query(table),
    rpc: async (fn: string, args: Record<string, unknown>) => {
      t.calls.push({ fn, args })
      if (t.throws) throw new Error('network down')
      return t.answer
    },
  }),
}))
vi.mock('@/lib/spaces/store', () => ({ loadRootSpaceId: async () => 'root-space' }))
vi.mock('@/lib/pricing/settings', () => ({ featureGatesLive: async () => t.gatesLive }))
vi.mock('@/lib/pricing/space-allowance', () => ({ spaceAllowanceVerdict: async () => t.verdict }))
vi.mock('@/lib/spaces/counted-meters', () => ({ checkJourneyPeopleMeter: async () => t.meter }))
vi.mock('./publish-gate', () => ({ resolveJourneyPublishRule: async () => t.rule, checkJourneyPublish: async () => t.unlocked }))
vi.mock('@/lib/log', () => ({ log: { info: () => {}, warn: () => {}, error: () => {} }, briefError: (e: unknown) => String(e) }))

import { takeJourneyPublishSlot, takeJourneySeats } from './capacity'
import { JOURNEY_FULL_MESSAGE } from './journey-access'

const answer = (data: unknown) => { t.answer = { data, error: null } }
const fails = (code: string) => { t.answer = { data: null, error: { code, message: 'nope' } } }

beforeEach(() => {
  t.calls = []
  t.throws = false
  t.gatesLive = true
  t.verdict = { enforced: true, effective: 25 }
  t.meter = { ok: true }
  t.unlocked = { ok: true }
  t.rule = { kind: 'counted', cap: 1, spaceId: null, authorId: 'sample-author', message: 'Free spaces publish one Journey.' }
  t.tables = {
    journey_plans: [{ id: 'plan-1', space_id: 'space-1', author_id: 'sample-author' }],
    journey_enrollments: [],
    profiles: [{ id: 'sample-author', membership_tier: 'free' }],
  }
  answer({ status: 'published' })
})

describe('publishing', () => {
  it('sends the plan, the target, the cap and the scope to the locked writer', async () => {
    t.rule = { ...t.rule, cap: 10, spaceId: 'space-1' }
    expect(await takeJourneyPublishSlot('plan-1', 'unlisted')).toEqual({ ok: true, locked: true })
    expect(t.calls).toEqual([{ fn: 'journey_publish_within_cap', args: { _plan: 'plan-1', _visibility: 'unlisted', _cap: 10, _space: 'space-1' } }])
  })

  it('treats a retry of a publish that already landed as done', async () => {
    answer({ status: 'already_published' })
    expect(await takeJourneyPublishSlot('plan-1', 'public')).toEqual({ ok: true, locked: true })
  })

  it('refuses with the plan message when the other tab took the last place', async () => {
    answer({ status: 'over_cap', used: 1 })
    expect(await takeJourneyPublishSlot('plan-1', 'unlisted')).toEqual({ ok: false, message: 'Free spaces publish one Journey.' })
  })

  it('asks the publisher to try again when the Journey moved Space mid-publish', async () => {
    answer({ status: 'scope_changed' })
    const r = await takeJourneyPublishSlot('plan-1', 'unlisted')
    expect(r.ok).toBe(false)
  })

  it('makes no database call when nothing is counted (a paid plan, or the grace window)', async () => {
    t.rule = { kind: 'open' }
    expect(await takeJourneyPublishSlot('plan-1', 'unlisted')).toEqual({ ok: true, locked: false })
    expect(t.calls).toEqual([])
  })

  it('passes a rule refusal straight through without writing', async () => {
    t.rule = { kind: 'refused', message: 'Listing a Journey in the public library is a paid feature.' }
    expect(await takeJourneyPublishSlot('plan-1', 'public')).toEqual({ ok: false, message: 'Listing a Journey in the public library is a paid feature.' })
    expect(t.calls).toEqual([])
  })

  it.each([['PGRST202'], ['42883']])('NOT INSTALLED (%s): falls back to the earlier count, and honours its answer', async (code) => {
    fails(code)
    expect(await takeJourneyPublishSlot('plan-1', 'unlisted')).toEqual({ ok: true, locked: false })
    t.unlocked = { ok: false, message: 'Free spaces publish one Journey.' }
    expect(await takeJourneyPublishSlot('plan-1', 'unlisted')).toEqual({ ok: false, message: 'Free spaces publish one Journey.' })
  })

  it('a failed or thrown call falls back the same way, it never publishes past a known count', async () => {
    fails('57014')
    t.unlocked = { ok: false, message: 'full' }
    expect(await takeJourneyPublishSlot('plan-1', 'unlisted')).toEqual({ ok: false, message: 'full' })
    t.throws = true
    t.unlocked = { ok: true }
    expect(await takeJourneyPublishSlot('plan-1', 'unlisted')).toEqual({ ok: true, locked: false })
  })
})

describe('seats', () => {
  beforeEach(() => answer({ status: 'seated', written: 1, needed: 1 }))

  it("a Space's Journey sends the people allowance the pricing boundary applies, counted per Journey", async () => {
    expect(await takeJourneySeats('plan-1', ['local-member'])).toEqual({ ok: true, locked: true })
    expect(t.calls).toEqual([{ fn: 'journey_seats_take_within_cap', args: { _plan: 'plan-1', _profiles: ['local-member'], _people_cap: 25, _people_scope: 'journey', _run: null } }])
  })

  it('a personal Journey (no Space, or the platform root) counts across the author, on the author tier', async () => {
    t.tables.journey_plans = [{ id: 'plan-1', space_id: 'root-space', author_id: 'sample-author' }]
    await takeJourneySeats('plan-1', ['local-member'])
    expect(t.calls[0].args).toMatchObject({ _people_cap: 10, _people_scope: 'author' })
  })

  it('sends no people cap while the plan gates are not live, or when the boundary enforces none', async () => {
    t.gatesLive = false
    await takeJourneySeats('plan-1', ['local-member'])
    t.gatesLive = true
    t.verdict = { enforced: false, effective: null }
    await takeJourneySeats('plan-1', ['local-member'])
    expect(t.calls.map((c) => [c.args._people_cap, c.args._people_scope])).toEqual([[null, null], [null, null]])
  })

  it('a whole Run roster goes in one call, without repeats', async () => {
    await takeJourneySeats('plan-1', ['a', 'b', 'a', 'c'], { runId: 'run-1' })
    expect(t.calls[0].args).toMatchObject({ _profiles: ['a', 'b', 'c'], _run: 'run-1' })
  })

  it('a person who already holds the seat is let through (the same request, sent twice)', async () => {
    answer({ status: 'replayed', written: 0, needed: 0 })
    expect(await takeJourneySeats('plan-1', ['local-member'])).toEqual({ ok: true, locked: true })
  })

  it('says the Journey is full when the last seat went to someone else', async () => {
    answer({ status: 'full', used: 12, needed: 1 })
    expect(await takeJourneySeats('plan-1', ['local-member'])).toEqual({ ok: false, error: JOURNEY_FULL_MESSAGE })
  })

  it("uses the pricing boundary's own sentence when the plan allowance is what filled", async () => {
    answer({ status: 'people_full', used: 25, needed: 1 })
    t.meter = { ok: false, error: 'This Journey has every place its Space plan includes.' }
    expect(await takeJourneySeats('plan-1', ['local-member'])).toEqual({ ok: false, error: 'This Journey has every place its Space plan includes.' })
    t.meter = { ok: true }
    expect(await takeJourneySeats('plan-1', ['local-member'])).toEqual({ ok: false, error: JOURNEY_FULL_MESSAGE })
  })

  it.each([['PGRST202'], ['42883'], ['57014']])('NOT INSTALLED or failed (%s): the caller carries on with its earlier check and write', async (code) => {
    fails(code)
    expect(await takeJourneySeats('plan-1', ['local-member'])).toEqual({ ok: true, locked: false })
  })

  it('an empty roster asks nothing', async () => {
    expect(await takeJourneySeats('plan-1', [])).toEqual({ ok: true, locked: false })
    expect(t.calls).toEqual([])
  })
})

describe('every door that counts goes through the locked writer', () => {
  const actions = readFileSync('app/(main)/journeys/actions.ts', 'utf8')
  it('the publish chokepoint takes its place after the ready check and before either write', () => {
    const body = actions.slice(actions.indexOf('export async function setJourneyVisibility'), actions.indexOf('export async function deleteJourney'))
    const slot = body.indexOf('takeJourneyPublishSlot(')
    expect(slot).toBeGreaterThan(body.indexOf('checkJourneyReadyToPublish('))
    expect(slot).toBeLessThan(body.indexOf('publishPlan('))
    expect(slot).toBeLessThan(body.indexOf('setPlanVisibility('))
  })
  it('both free enrol doors take the seat between the gate and the enrolment', () => {
    for (const door of ['export async function adoptPlanAction', 'export async function adoptJourney']) {
      const from = actions.indexOf(door)
      const body = actions.slice(from, actions.indexOf('\n}\n', from))
      expect(body.indexOf('takeJourneySeats(')).toBeGreaterThan(body.indexOf('checkFreeEnrol('))
      expect(body.indexOf('takeJourneySeats(')).toBeLessThan(body.indexOf('await adoptPlan('))
    }
  })
  it('a Run seats its roster through the same writer', () => {
    expect(readFileSync('lib/journeys/runs.ts', 'utf8')).toMatch(/takeJourneySeats\(input\.planId, .*\{ runId \}\)/)
  })
})
