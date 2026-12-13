import { describe, expect, it } from 'vitest'
import { answeredCount, askHint, dateChartReading, sanitizeAnswers, skyChartReading } from './profile-core'
import { computeBirthSky } from '@/lib/astrology/chart'
import type { NatalChart } from '@/lib/astrology/chart-data'

describe('team profile answers', () => {
  it('drops junk, caps motives at two and keeps a drained stage out of the lit ones', () => {
    const a = sanitizeAnswers({
      lights: ['shape', 'rally', 'finish', 'nope'],
      drains: 'finish',
      ask: 'yesno',
      hours: 'morning',
      weeklyHours: '6',
      motives: ['values', 'people', 'career'],
      never: '  Drop a big   ask in group chat ',
      profile_id: 'x',
    })
    expect(a).toEqual({
      lights: ['shape', 'rally'],
      drains: 'finish',
      ask: 'yesno',
      hours: ['morning'],
      weeklyHours: 6,
      motives: ['values', 'career'],
      never: 'Drop a big ask in group chat',
    })
    expect(answeredCount(a)).toBe(6)
  })

  it('starts empty for nothing stored', () => {
    const a = sanitizeAnswers(null)
    expect(answeredCount(a)).toBe(0)
    expect(askHint('Ana', a)).toBeNull()
  })

  it('rejects out-of-range hours', () => {
    expect(sanitizeAnswers({ weeklyHours: '200' }).weeklyHours).toBeNull()
    expect(sanitizeAnswers({ weeklyHours: '' }).weeklyHours).toBeNull()
  })

  it('words the ask hint a teammate reads', () => {
    const a = sanitizeAnswers({ ask: 'yesno', hours: ['morning', 'evening'], weeklyHours: 6 })
    expect(askHint('Ana Rivera', a)).toBe('Ana likes a yes or no question. Best in the mornings and evenings, about 6 hours a week.')
    expect(askHint('Ben', sanitizeAnswers({ weeklyHours: 1 }))).toBe('Ben has about 1 hour a week.')
  })
})

describe('chart half from a date-only chart', () => {
  const pt = (lon: number, sign: string) => ({ lon, sign }) as NatalChart['bodies']['sun']
  const chart: NatalChart = {
    v: 1,
    precision: 'date-only',
    bodies: {
      sun: pt(130, 'leo'),
      moon: pt(40, 'taurus'),
      mercury: pt(150, 'virgo'),
      venus: pt(100, 'cancer'),
      mars: pt(10, 'aries'),
      jupiter: pt(200, 'libra'),
      saturn: pt(280, 'capricorn'),
    },
  }

  it('reads work planets and the Chinese year, never Venus or Mars', () => {
    const r = dateChartReading(chart, '1987-08-02')
    expect(r.lines.map((l) => l.label)).toEqual(['Sun', 'Moon', 'Mercury', 'Jupiter', 'Saturn', 'Chinese year'])
    expect(r.lines.some((l) => /Cancer|Aries/.test(l.value))).toBe(false)
    expect(r.badges[0]).toBe('Leo Sun')
    expect(r.lines.at(-1)?.value).toBe('Fire Rabbit')
  })

  it('is empty without a chart', () => {
    expect(dateChartReading(null, '1987-08-02')).toEqual({ badges: [], lines: [], hasHouses: false })
  })
})

describe('chart half from the full birth sky', () => {
  it('reads direction, work and design with a birth time and city, Human Design first in the badges', () => {
    const sky = computeBirthSky({ instantMs: Date.parse('1987-08-02T14:30:00Z'), lat: 33.04, lng: -117.29 })
    const r = skyChartReading(sky, '1987-08-02')!
    expect(r.hasHouses).toBe(true)
    const keys = r.lines.map((l) => l.label)
    for (const k of ['North Node', 'Midheaven', 'Saturn', 'Human Design', 'Chinese year']) expect(keys).toContain(k)
    expect(new Set(r.lines.map((l) => l.group))).toEqual(new Set(['direction', 'work', 'design']))
    expect(r.badges[0]).toMatch(/^(Manifestor|Generator|Manifesting Generator|Projector|Reflector) \d\/\d$/)
    expect(r.lines.some((l) => /Venus/.test(l.label))).toBe(false)
  })

  it('leaves houses out without a birth time, and is null without a sky', () => {
    const r = skyChartReading(computeBirthSky({ date: '1987-08-02' }), '1987-08-02')!
    expect(r.hasHouses).toBe(false)
    expect(r.lines.map((l) => l.label)).not.toContain('Midheaven')
    expect(skyChartReading(null, '1987-08-02')).toBeNull()
  })
})
