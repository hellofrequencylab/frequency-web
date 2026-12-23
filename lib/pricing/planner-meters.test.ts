// The five planner meters and the two reserved add-on keys (Path B decisions 2026-12-21, answers 3
// and 5). One row per key: its three plan quantities, pinned, so a change to a number in
// lib/pricing/meter-limits.ts that the owner did not decide fails here. The pure verdict is asked for
// each key the way a write asks it: room below the cap, refused at it, nothing taken from a Space that
// is already over, and nothing at all while the limits are not live.
import { describe, expect, it } from 'vitest'
import { buckets } from '@/lib/apps/plan-preview'
import { FEATURE_GATES } from './gates'
import { allowanceAt, allowanceVerdict, featureMeter } from './feature-meters'
import { PLACEHOLDER_METER_LIMITS, type Allowance } from './meter-limits'

type Row = [key: string, free: Allowance, business: Allowance, collective: Allowance]

const PLANNER: Row[] = [
  ['space_checkin_stations', 1, 1, 3],
  ['space_qr_scheduled_redirects', 0, 1, 3],
  ['space_program_cohorts', 1, 1, 3],
  ['space_loyalty_campaigns', 0, 1, 3],
  ['space_reward_notices', 0, 100, 500],
]
const ADD_ONS: Row[] = [
  ['onesky_client_reports', 0, 0, 0],
  ['mindmap_expanded', 12, 12, 12],
]

/** The slider's own key for each server key. Check-in stations left the slider on 2026-12-22 (ruling 3A). */
const PLANNER_KEY: Record<string, string> = {
  space_qr_scheduled_redirects: 'redirects',
  space_program_cohorts: 'cohorts',
  space_loyalty_campaigns: 'rewards',
  space_reward_notices: 'notices',
}

describe('the planner meters and the reserved add-on keys resolve', () => {
  it.each([...PLANNER, ...ADD_ONS])('%s: Space %s, Business %s, Collective %s', (key, free, business, collective) => {
    expect(featureMeter(key)?.axis).toBe('plan')
    expect(allowanceAt(key, 'free')).toBe(free)
    expect(allowanceAt(key, 'business')).toBe(business)
    expect(allowanceAt(key, 'collective')).toBe(collective)
  })

  it.each([...PLANNER, ...ADD_ONS])('%s: the sibling plans read their rung', (key, _free, business, collective) => {
    expect(allowanceAt(key, 'nonprofit')).toBe(business)
    expect(allowanceAt(key, 'independent')).toBe(business)
    expect(allowanceAt(key, 'nonprofit_collective')).toBe(collective)
  })

  it.each(PLANNER.filter(([key]) => key in PLANNER_KEY))('%s: the Business number is the planner floor', (key, _free, business) => {
    const floors = Object.fromEntries(buckets.flatMap((b) => b.meters.map(([k, , floor]) => [k, floor])))
    expect(floors[PLANNER_KEY[key]!]).toBe(business)
  })

  it('none of the new keys is also a gate', () => {
    for (const [key] of [...PLANNER, ...ADD_ONS]) expect(FEATURE_GATES).not.toHaveProperty(key)
  })

  it('a free Space keeps what it can do today: one station at its own door, one Run on its Circle', () => {
    expect(PLACEHOLDER_METER_LIMITS.space_checkin_stations!.free).toBeGreaterThan(0)
    expect(PLACEHOLDER_METER_LIMITS.space_program_cohorts!.free).toBeGreaterThan(0)
  })

  it('the add-ons are in no plan: reports are 0 (nobody is refused until they are on sale), maps are the standard 12 on every plan', () => {
    expect(Object.values(PLACEHOLDER_METER_LIMITS.onesky_client_reports!)).toEqual([0, 0, 0])
    expect(new Set(Object.values(PLACEHOLDER_METER_LIMITS.mindmap_expanded!))).toEqual(new Set([12]))
  })
})

describe('each planner meter answers a write the same way', () => {
  it.each(PLANNER)('%s on Business: room below the cap, refused at it', (key, _f, business) => {
    const cap = business as number
    expect(allowanceVerdict(key, 'business', cap - 1, { gatesLive: true }).allowed).toBe(true)
    const full = allowanceVerdict(key, 'business', cap, { gatesLive: true, floor: cap })
    expect(full).toMatchObject({ allowed: false, enforced: true, remaining: 0, allowance: cap })
  })

  it.each(PLANNER)('%s: a Space already over the number keeps all of it and is only refused more', (key, _f, business) => {
    const held = (business as number) + 4
    const v = allowanceVerdict(key, 'business', held, { gatesLive: true, floor: held })
    // The effective cap is what it holds, never less: there is no state in which it must give one up.
    expect(v).toMatchObject({ allowed: false, grandfathered: true, effective: held, used: held, remaining: 0 })
  })

  it.each(PLANNER)('%s: after a move down to the free Space, what was built stays and only growth stops', (key, free) => {
    const held = 3
    const v = allowanceVerdict(key, 'free', held, { gatesLive: true, floor: held })
    expect(v.effective).toBe(Math.max(free as number, held))
    expect(v.allowed).toBe(false)
  })

  it.each([...PLANNER, ...ADD_ONS])('%s: nothing is enforced before the limits are live', (key) => {
    expect(allowanceVerdict(key, 'free', 1_000_000, { gatesLive: false })).toMatchObject({ allowed: true, enforced: false })
  })

  it('client reports are in no plan once the limits are live: only a purchase opens them', () => {
    for (const plan of ['free', 'business', 'collective']) {
      expect(allowanceVerdict('onesky_client_reports', plan, 0, { gatesLive: true })).toMatchObject({ allowed: false, enforced: true })
    }
  })
})
