import { afterAll, describe, expect, it, vi } from 'vitest'
import { buckets, businessPrice, businessTop, collectivePrice, limits, meterKeys, presets, quote, shareMax, shareTotal, standaloneLimits, startPlan } from '@/lib/apps/plan-preview'
import { allowanceAt, FEATURE_METERS } from './feature-meters'
import { serverMeterKey } from './allocation-plan'

// The ladder as sold from February 1, 2027. The map reads the date when it loads, so the date is set first.
vi.hoisted(() => vi.setSystemTime(new Date('2027-02-01T08:00:00Z')))
afterAll(() => vi.useRealTimers())

// MOVING UP A RUNG NEVER LOSES ANYTHING (owner ruling 4A, 2026-12-22): standalone app, then Business at any
// budget, then Collective, then Network. Unlimited (null) is the most a rung can give.
const most = (n: number | null) => n ?? Infinity
const at = (key: string, plan: string) => most(allowanceAt(key, plan))

describe('the value ladder only goes up', () => {
  it.each(Object.entries(standaloneLimits).filter(([key]) => serverMeterKey(key)))('%s: a standalone app never beats Business, nor Business Collective', (key, alone) => {
    const meter = serverMeterKey(key)!
    expect(at(meter, 'business')).toBeGreaterThanOrEqual(alone)
    expect(at(meter, 'collective')).toBeGreaterThanOrEqual(at(meter, 'business'))
  })

  it('every plan limit rises or holds from the free Space to Network, and Non Profit never gets less than its twin', () => {
    const keys = Object.values(FEATURE_METERS).filter((m) => m.axis === 'plan').map((m) => Object.keys(FEATURE_METERS).find((k) => FEATURE_METERS[k] === m)!)
    expect(keys.length).toBeGreaterThan(20)
    for (const key of keys) {
      expect(at(key, 'business'), `${key} business`).toBeGreaterThanOrEqual(at(key, 'free'))
      expect(at(key, 'collective'), `${key} collective`).toBeGreaterThanOrEqual(at(key, 'business'))
      expect(at(key, 'network'), `${key} network`).toBeGreaterThanOrEqual(at(key, 'collective'))
      expect(at(key, 'nonprofit'), `${key} nonprofit`).toBeGreaterThanOrEqual(at(key, 'business'))
      expect(at(key, 'nonprofit_collective'), `${key} nonprofit collective`).toBeGreaterThanOrEqual(at(key, 'collective'))
    }
  })

  it('no Business budget or mix goes below the Business standard or above Collective', () => {
    const collective = quote({ ...startPlan(), price: collectivePrice }).capacity
    const full = buckets.map((_, i) => buckets.map((_, k) => (k === i || k === (i + 1) % buckets.length || k === (i + 2) % buckets.length ? shareMax : 0)))
    for (const parts of [...Object.values(presets), ...full]) {
      expect(parts.reduce((a, b) => a + b, 0)).toBe(shareTotal)
      for (let price = businessPrice; price <= businessTop; price++) {
        for (const [key, amount] of Object.entries(limits({ ...startPlan(), price, parts }))) {
          expect(amount, key).toBeGreaterThanOrEqual(at(meterKeys[key as keyof typeof meterKeys], 'business'))
          expect(amount, key).toBeLessThanOrEqual(collective[key]!)
        }
      }
    }
  })

  it('what the calculator says Collective includes is what the server enforces', () => {
    for (const [key, amount] of Object.entries(quote({ ...startPlan(), price: collectivePrice }).capacity)) {
      expect(amount, key).toBe(at(meterKeys[key as keyof typeof meterKeys], 'collective'))
    }
  })
})
