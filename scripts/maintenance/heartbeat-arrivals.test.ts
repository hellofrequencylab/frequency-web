import { describe, it, expect } from 'vitest'
import { assessArrivals, formatArrivals, parseChecks } from './heartbeat-arrivals.mjs'

// Self-test for the heartbeat arrival check (SCAN-1502). No network: every case drives the parsed
// Healthchecks v3 payload. The case worth the file is the second: a monitored job whose check is
// missing reads as healthy to every wiring check in the repo, and is exactly a dead switch.

const check = (slug: string, status: string, last_ping: string | null = '2026-12-02T02:30:00+00:00') => ({
  name: slug,
  slug,
  status,
  last_ping,
})

describe('heartbeat-arrivals', () => {
  it('all monitored checks up is a clean run that still says what it counted', () => {
    const a = assessArrivals(['process-queue', 'nurture'], parseChecks({ checks: [check('process-queue', 'up'), check('nurture', 'grace')] }))
    expect(a.red).toEqual([])
    expect(formatArrivals(a)).toContain('2 of 2 monitored crons have a live check')
  })

  it('a monitored job with no check, a never-pinged check and a down check are all red', () => {
    const a = assessArrivals(
      ['process-queue', 'nurture', 'weekly-digest', 'billing-renewals'],
      parseChecks({ checks: [check('process-queue', 'up'), check('nurture', 'new', null), check('weekly-digest', 'down')] }),
    )
    expect(a.red.map((r) => `${r.job}:${r.verdict}`)).toEqual(['nurture:never', 'weekly-digest:down', 'billing-renewals:missing'])
    expect(formatArrivals(a)).toContain('Paging-blind')
  })

  it('matches by slug first, then by name', () => {
    const a = assessArrivals(['nurture'], parseChecks({ checks: [{ name: 'nurture', slug: 'other', status: 'up', last_ping: null }] }))
    expect(a.red).toEqual([])
  })

  it('a paused check is reported, not hidden, and not counted as up', () => {
    const a = assessArrivals(['nurture'], parseChecks({ checks: [check('nurture', 'paused')] }))
    expect(a.paused).toHaveLength(1)
    expect(a.up).toBe(0)
    expect(formatArrivals(a)).toContain('Paused')
  })

  it('a bad key or a broken fetch fails loudly instead of reading as all clear', () => {
    expect(() => parseChecks({ error: 'wrong api key' })).toThrow(/Healthchecks read failed: wrong api key/)
    expect(() => parseChecks([])).toThrow(/no checks array/)
    expect(() => assessArrivals([], [])).toThrow(/monitored set is empty/)
  })
})
