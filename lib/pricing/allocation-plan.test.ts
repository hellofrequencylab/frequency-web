import { describe, it, expect } from 'vitest'
import { buckets, limits, presets, quote, startPlan, type Plan } from '@/lib/apps/plan-preview'
import {
  ALLOCATION_FEATURE_KEYS,
  EXPANSION_GRANTS,
  PLANNER_METER_KEYS,
  PLAN_MIX_METADATA_KEY,
  allocationGrantsForPlan,
  decodePlanSelection,
  encodePlanSelection,
  isAllocationFeatureKey,
  planSelectionFromMetadata,
  serverMeterKey,
} from './allocation-plan'

// QUOTE TO ENTITLEMENT, THE PURE HALF. What is locked here:
//   1. every planner meter is either mapped to a server key or named as unmapped, never silently lost;
//   2. the rows granted are the planner's OWN numbers, recomputed, for mapped meters only;
//   3. the compact selection survives a round trip and anything tampered with reads as nothing;
//   4. the selection fits Stripe's metadata limits with room to spare.

const balanced = (over: Partial<Plan> = {}): Plan => ({ ...startPlan(), ...over })
const byKey = (plan: unknown) => Object.fromEntries(allocationGrantsForPlan(plan).map((g) => [g.featureKey, g]))

describe('the planner key map', () => {
  it('every limit the slider sells has a server key, and every key is on the slider', () => {
    const plannerKeys = buckets.flatMap((b) => b.meters.map((m) => m[0]))
    for (const key of plannerKeys) expect(serverMeterKey(key), key).not.toBeNull()
    expect(Object.keys(PLANNER_METER_KEYS).sort()).toEqual([...plannerKeys].sort())
  })

  it('what left the slider is not sold (owner ruling 3A)', () => {
    for (const gone of ['summaries', 'runs', 'rooms', 'alerts', 'stations', 'variants', 'seats', 'boards']) {
      expect(PLANNER_METER_KEYS).not.toHaveProperty(gone)
      expect(limits(balanced())).not.toHaveProperty(gone)
    }
    // Rooms or staff has no server key at all, so it can only be described.
    expect(serverMeterKey('rooms')).toBeNull()
  })

  it('maps each sold limit to the meter that enforces it', () => {
    expect(PLANNER_METER_KEYS).toEqual({
      redirects: 'space_qr_scheduled_redirects',
      cohorts: 'space_program_cohorts',
      rewards: 'space_loyalty_campaigns',
      notices: 'space_reward_notices',
      codes: 'space_qr',
      journeys: 'space_journey_publish',
      circles: 'space_circles',
      funnels: 'space_funnels',
      contacts: 'space_crm',
    })
    expect(serverMeterKey('stations')).toBe('space_checkin_stations')
    expect(EXPANSION_GRANTS.chart.featureKey).toBe('onesky_client_reports')
    expect(EXPANSION_GRANTS.maps.featureKey).toBe('mindmap_expanded')
  })

  it('only keys that can be bought count as allocation keys', () => {
    expect(isAllocationFeatureKey('space_qr')).toBe(true)
    expect(isAllocationFeatureKey('mindmap_expanded')).toBe(true)
    expect(isAllocationFeatureKey('space_email')).toBe(false)
    expect(isAllocationFeatureKey('codes')).toBe(false) // a planner key is not a server key
    expect(isAllocationFeatureKey(null)).toBe(false)
    expect(new Set(ALLOCATION_FEATURE_KEYS).size).toBe(ALLOCATION_FEATURE_KEYS.length)
    expect(ALLOCATION_FEATURE_KEYS).toHaveLength(14)
  })
})

describe('the rows a selection grants', () => {
  it('the Balanced $99 mix grants 62 managed codes', () => {
    const grants = byKey(balanced())
    expect(grants.space_qr).toEqual({ featureKey: 'space_qr', quantity: 62, sourceKind: 'mix' })
  })

  it('grants exactly the planner numbers for every sold limit and nothing else', () => {
    const plan = balanced({ price: 87, parts: [...presets.Agency] })
    const planner = limits(plan)
    const grants = allocationGrantsForPlan(plan)
    expect(grants).toHaveLength(Object.keys(PLANNER_METER_KEYS).length)
    for (const [plannerKey, featureKey] of Object.entries(PLANNER_METER_KEYS)) {
      expect(byKey(plan)[featureKey]?.quantity, plannerKey).toBe(planner[plannerKey])
    }
    expect(grants.every((g) => g.sourceKind === 'mix')).toBe(true)
  })

  it('Collective writes no row for what it leaves unlimited, so a row can never cap it', () => {
    const grants = byKey(balanced({ price: 149 }))
    expect(grants.space_journey_publish).toBeUndefined()
    expect(grants.space_funnels).toBeUndefined()
    expect(grants.space_qr).toMatchObject({ quantity: 100 })
    expect(Object.keys(grants)).toHaveLength(7)
  })

  it('an expansion is an add-on row beside the mix, in either mode', () => {
    const space = byKey(balanced({ selected: ['maps', 'chart'] }))
    expect(space.mindmap_expanded).toEqual({ featureKey: 'mindmap_expanded', quantity: 24, sourceKind: 'addon' })
    expect(space.onesky_client_reports).toEqual({ featureKey: 'onesky_client_reports', quantity: 1, sourceKind: 'addon' })
    const solo = byKey(balanced({ mode: 'solo', standalone: [], selected: ['maps'] }))
    expect(Object.keys(solo)).toEqual(['mindmap_expanded'])
  })

  it('a standalone selection grants scoped add-on rows only, for the apps picked', () => {
    const grants = allocationGrantsForPlan(balanced({ mode: 'solo', standalone: ['qr', 'events', 'book'] }))
    // Bookings buys rooms, which has no server key yet, so it writes nothing.
    expect(grants).toEqual([
      { featureKey: 'space_checkin_stations', quantity: 5, sourceKind: 'addon' },
      { featureKey: 'space_qr', quantity: 25, sourceKind: 'addon' },
    ])
  })

  it('a Space mix ignores the standalone picks, exactly as the planner quote does', () => {
    const withPicks = allocationGrantsForPlan(balanced({ standalone: ['qr', 'events', 'book'] }))
    expect(withPicks).toEqual(allocationGrantsForPlan(balanced({ standalone: [] })))
  })

  it('an invalid selection grants nothing, and never throws', () => {
    expect(allocationGrantsForPlan(null)).toEqual([])
    expect(allocationGrantsForPlan({})).toEqual([])
    expect(allocationGrantsForPlan(balanced({ price: 9999 }))).toEqual([])
    expect(allocationGrantsForPlan(balanced({ parts: [200, 200, 200, 200, 0, 0] }))).toEqual([])
  })

  it('client totals on the object change nothing: only the selection is read', () => {
    const honest = allocationGrantsForPlan(balanced())
    const padded = { ...balanced(), capacity: { codes: 100_000 }, limits: { codes: 100_000 }, monthly: 1, invoice: 1 }
    expect(allocationGrantsForPlan(padded)).toEqual(honest)
  })
})

describe('the compact selection a subscription carries', () => {
  it('round-trips every preset at both ends of the price range, monthly and yearly', () => {
    for (const parts of Object.values(presets)) {
      for (const price of [49, 77, 99, 149]) {
        for (const annual of [false, true]) {
          const plan = balanced({ price, parts: [...parts], annual, selected: ['chart', 'maps'], standalone: ['book', 'events', 'qr'] })
          const code = encodePlanSelection(plan)!
          const back = decodePlanSelection(code)!
          expect(quote(back)).toEqual(quote(plan))
          expect(allocationGrantsForPlan(back)).toEqual(allocationGrantsForPlan(plan))
          expect(encodePlanSelection(back)).toBe(code)
        }
      }
    }
  })

  it('reads as the documented layout', () => {
    expect(encodePlanSelection(balanced({ selected: ['maps'] }))).toBe('v4|s|99|m|100.100.100.100.100.100|maps|qr')
  })

  it('fits Stripe metadata: one key, and the longest possible value is far under 500 characters', () => {
    const widest = balanced({ price: 149, parts: [101, 100, 100, 100, 100, 99], annual: true, selected: ['maps', 'chart'], standalone: ['qr', 'events', 'book'] })
    const code = encodePlanSelection(widest)!
    expect(code.length).toBeLessThanOrEqual(60)
    expect(PLAN_MIX_METADATA_KEY.length).toBeLessThanOrEqual(40) // Stripe's key limit
  })

  it('does not carry the slider locks, which buy nothing', () => {
    const back = decodePlanSelection(encodePlanSelection(balanced({ held: [0, 3] }))!)!
    expect(back.held).toEqual([])
  })

  it.each([
    ['empty', ''],
    ['the format before this one', 'v3|s|99|m|100.100.100.100.100.100||qr'],
    ['a price outside the range', 'v4|s|900|m|100.100.100.100.100.100||qr'],
    ['parts that do not sum to 600', 'v4|s|99|m|99.100.100.100.100.100||qr'],
    ['five parts', 'v4|s|99|m|100.100.100.100.200||qr'],
    ['a non-canonical number', 'v4|s|099|m|100.100.100.100.100.100||qr'],
    ['a decimal', 'v4|s|99.5|m|100.100.100.100.100.100||qr'],
    ['an unknown expansion', 'v4|s|99|m|100.100.100.100.100.100|gold|qr'],
    ['a repeated app', 'v4|o|99|m|100.100.100.100.100.100||qr.qr'],
    ['a stray field', 'v4|s|99|m|100.100.100.100.100.100||qr|codes=100000'],
    ['an unknown mode', 'v4|x|99|m|100.100.100.100.100.100||qr'],
    ['far too long', `v4|s|99|m|${'1.'.repeat(400)}||qr`],
  ])('a tampered code reads as nothing: %s', (_name, code) => {
    expect(decodePlanSelection(code)).toBeNull()
    expect(allocationGrantsForPlan(decodePlanSelection(code))).toEqual([])
  })

  it('reads the selection off metadata, and nothing off metadata without it', () => {
    const code = encodePlanSelection(balanced())!
    expect(planSelectionFromMetadata({ kind: 'space_plan', [PLAN_MIX_METADATA_KEY]: code })?.price).toBe(99)
    expect(planSelectionFromMetadata({ kind: 'space_plan', plan: 'business' })).toBeNull()
    expect(planSelectionFromMetadata(null)).toBeNull()
    expect(planSelectionFromMetadata({ [PLAN_MIX_METADATA_KEY]: 42 })).toBeNull()
  })
})
