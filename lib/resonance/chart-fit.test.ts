import { describe, it, expect } from 'vitest'
import { computeBirthSky } from '@/lib/astrology/chart'
import { affinity, resonanceReasons } from './score'
import { chartFit, type ChartSide } from './chart-fit'

// Made-up births, not real people.
const side = (iso: string, over: Partial<ChartSide> = {}): ChartSide => {
  const ms = Date.parse(iso)
  return {
    sky: computeBirthSky({ instantMs: ms, lat: 40.7, lng: -74 }),
    birth: { date: iso.slice(0, 10), timeConfidence: 'exact' },
    optedIn: true,
    chartPublic: false,
    ...over,
  }
}
const A = side('1990-04-10T07:45:00Z')
const B = side('1991-08-02T15:10:00Z')

describe('chartFit', () => {
  it('reads nothing unless both people opted in and have a chart', () => {
    expect(chartFit({ ...A, optedIn: false }, B)).toBeNull()
    expect(chartFit(A, { ...B, optedIn: false })).toBeNull()
    expect(chartFit(A, { ...B, birth: null })).toBeNull()
  })

  it('is symmetric in fit and never names a placement the other person kept private', () => {
    const ab = chartFit(A, B)!
    const ba = chartFit(B, A)!
    expect(ab.fit).toBeCloseTo(ba.fit, 10)
    expect(ab.why).toBe('your charts click')
  })

  it('with their chip on, may name their Sun sign and nothing else', () => {
    const r = chartFit(A, { ...B, chartPublic: true })!
    expect(r.why).toBe('your charts click (they are a Leo Sun)')
  })
})

describe('the chart term in affinity', () => {
  const base = { sharedCircles: 1, sharedJourneys: 0, sharedPractices: 0, sharedPillars: 0 }
  it('changes nothing when absent', () => {
    expect(affinity({ ...base, chartFit: null })).toBe(affinity(base))
  })
  it('carries at most 30 percent of affinity', () => {
    const none = affinity(base)
    expect(affinity({ ...base, chartFit: 1 })).toBeCloseTo(0.7 * none + 0.3, 10)
    expect(affinity({ ...base, chartFit: 0 })).toBeCloseTo(0.7 * none, 10)
    // A chart alone (metro pool, no other overlap) tops out at 0.3.
    expect(affinity({ sharedCircles: 0, sharedJourneys: 0, sharedPractices: 0, sharedPillars: 0, chartFit: 1 })).toBeCloseTo(0.3, 10)
  })
  it('shows the chart why-line after a shared Circle', () => {
    expect(resonanceReasons({ ...base, chartWhy: 'your charts click' }).map((r) => r.kind)).toEqual(['circle', 'chart'])
  })
})
