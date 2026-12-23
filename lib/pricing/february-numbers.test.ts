import { afterEach, describe, expect, it, vi } from 'vitest'

// The bigger plan limits start with the new prices (owner ruling 1A, 2026-12-22), not with the release that
// carries them.
afterEach(() => { vi.useRealTimers(); vi.resetModules(); vi.unstubAllEnvs() })
async function on(date: string) {
  vi.resetModules()
  vi.setSystemTime(new Date(date))
  return import('./meter-limits')
}

describe('the February 1, 2027 plan limits', () => {
  it('the live map keeps today\'s numbers until midnight in California', async () => {
    const { PLACEHOLDER_METER_LIMITS: live, FEBRUARY_METER_LIMITS: next } = await on('2027-02-01T07:59:59Z')
    expect(live.space_qr).toEqual({ free: 0, business: 3, collective: 5, nonprofit: 5, nonprofit_collective: 5 })
    expect(live.space_checkin_stations).toEqual({ free: 1, business: 1, collective: 3 })
    // The calculator and the plan mix already read February's.
    expect(next.space_qr).toMatchObject({ free: 0, business: 25, collective: 100 })
  })
  it('then the live map is February\'s, with every other number unchanged', async () => {
    const { PLACEHOLDER_METER_LIMITS: live, FEBRUARY_METER_LIMITS: next } = await on('2027-02-01T08:00:00Z')
    expect(live).toEqual(next)
    expect(live.space_qr).toEqual({ free: 0, business: 25, collective: 100, nonprofit: 25, nonprofit_collective: 100 })
    expect(live.space_team!.network).toBe(10)
    expect(live.space_crm).toMatchObject({ business: 5_000, collective: 25_000 })
  })
  it('never lowers a number', async () => {
    const { PLACEHOLDER_METER_LIMITS: live, FEBRUARY_METER_LIMITS: next } = await on('2026-12-22T20:00:00Z')
    for (const [key, row] of Object.entries(live)) for (const [plan, n] of Object.entries(row)) {
      expect(next[key]![plan] ?? Infinity, `${key} ${plan}`).toBeGreaterThanOrEqual(n ?? Infinity)
    }
  })
})
