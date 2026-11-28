import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }))
const flag = vi.hoisted(() => ({ on: true }))
vi.mock('@/lib/platform-flags', async (orig) => ({ ...(await orig<object>()), veraAutonomyEnabledFlag: async () => flag.on }))

import { AUTONOMY_NOT_BEFORE, autonomyDateReached, isAutonomyEnabled } from './autonomy-config'

describe('the owner date on autonomous sends (SCAN-1367)', () => {
  it('holds every autonomous send before 1 Feb 2027 Pacific, even with the switch on', async () => {
    expect(AUTONOMY_NOT_BEFORE).toBe('2027-02-01T08:00:00Z')
    expect(await isAutonomyEnabled(new Date('2027-01-31T23:59:00-08:00'))).toBe(false)
    expect(autonomyDateReached(new Date('2027-02-01T00:00:00-08:00'))).toBe(true)
  })
  it('defers to the switch once the date has passed', async () => {
    flag.on = true
    expect(await isAutonomyEnabled(new Date('2027-02-02T00:00:00Z'))).toBe(true)
    flag.on = false
    expect(await isAutonomyEnabled(new Date('2027-02-02T00:00:00Z'))).toBe(false)
  })
})
