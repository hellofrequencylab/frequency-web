import { describe, expect, it } from 'vitest'
import { sampleGrowth } from '@/lib/analytics/growth.test'
import { parseSiteHealthRequest, siteHealthOf } from './site-health'

describe('parseSiteHealthRequest', () => {
  it('defaults to a 7-day window against a 28-day baseline', () => {
    expect(parseSiteHealthRequest({})).toEqual({ days: 7, baselineDays: 28 })
    expect(parseSiteHealthRequest({ days: 1 })).toEqual({ days: 1, baselineDays: 28 })
  })
  it('refuses anything but a whole number of days up to 30', () => {
    for (const bad of [{ days: 0 }, { days: 31 }, { days: 2.5 }, { days: '7' }, [], null, 'x']) {
      expect(parseSiteHealthRequest(bad)).toHaveProperty('error')
    }
  })
})

describe('siteHealthOf', () => {
  const now = new Date('2026-12-08T12:00:00Z')
  const withCampaign = {
    ...sampleGrowth,
    newMembers: 1,
    measurement: { ...sampleGrowth.measurement, signupEventsExpected: 1 },
    campaigns: [{ source: 'Jane Doe <jane@example.com>', medium: 'x', campaign: 'secret-label', converting_channel: 'x', signups: 1, eligible: 1, pending: 0, activated: 0 }],
  }
  it('carries the builder steps, stages and investigations for both windows', () => {
    const r = siteHealthOf(withCampaign, sampleGrowth, now)
    expect(r.as_of).toBe('2026-12-08T12:00:00.000Z')
    expect(r.current.builder).toHaveLength(6)
    expect(r.current.builder[0]).toEqual({ step: 1, event: 'createspace.view', label: 'createspace.view', visits: 0, mature_visits: 0 })
    expect(r.current.investigations.some((i) => i.id === 'signup-coverage')).toBe(true)
    expect(r.baseline.window_days).toBe(30)
  })
  it('never lets operator-typed campaign labels or member data out', () => {
    const text = JSON.stringify(siteHealthOf(withCampaign, sampleGrowth, now))
    expect(text).not.toContain('jane@example.com')
    expect(text).not.toContain('secret-label')
  })
})
