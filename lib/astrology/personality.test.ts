import { describe, it, expect } from 'vitest'
import { computeBirthSky } from './chart'
import { personalityMatch, personalityReading } from './personality'

const timed = (iso: string) => ({
  sky: computeBirthSky({ instantMs: Date.parse(iso), lat: 33.04, lng: -117.29 })!,
  birthDate: iso.slice(0, 10),
})

describe('personalityReading', () => {
  it('reads the Big Three, element, Human Design and Chinese year from a timed sky', () => {
    const p = timed('1985-06-15T14:30:00Z')
    const r = personalityReading(p.sky, p.birthDate)!
    expect(r.bigThree).toMatch(/^Gemini Sun, \w+ Moon, \w+ Rising$/)
    expect(r.humanDesign).toMatchObject({ type: 'Generator', profile: '2/5', authority: 'Sacral' })
    expect(r.chinese).toEqual({ animal: 'Ox', element: 'Wood' })
    expect(r.lines.map((l) => l.label)).toEqual(['Sun', 'Moon', 'Rising', 'Element', 'Human Design', 'Authority', 'Profile', 'Chinese year'])
    for (const l of r.lines) expect(l.text.length).toBeGreaterThan(5)
  })

  it('a date-only sky reads the Sun, element and Chinese year only', () => {
    const r = personalityReading(computeBirthSky({ date: '1990-07-04' }), '1990-07-04')!
    expect(r.bigThree).toBe('Cancer Sun')
    expect(r.humanDesign).toBeNull()
    expect(r.lines.map((l) => l.label)).toEqual(['Sun', 'Element', 'Chinese year'])
  })

  it('is null without a sky or date', () => {
    expect(personalityReading(null, '1990-07-04')).toBeNull()
  })

  it('never uses em dashes or romance words in any reading line', () => {
    for (let m = 1; m <= 12; m++) {
      const p = timed(`19${70 + m}-${String(m).padStart(2, '0')}-1${m % 9}T0${m % 10}:15:00Z`)
      for (const l of personalityReading(p.sky, p.birthDate)!.lines) {
        expect(l.text).not.toMatch(/—|romanc|attract|sexual/i)
      }
    }
  })
})

describe('personalityMatch', () => {
  it('is symmetric and gives a headline, band and attributed lists', () => {
    const a = timed('1985-06-15T14:30:00Z')
    const b = timed('1972-11-03T02:10:00Z')
    const ab = personalityMatch(a, b)!
    const ba = personalityMatch(b, a)!
    expect(ab.score).toBeCloseTo(ba.score, 6)
    expect(ab.band).toBe(ba.band)
    expect(ab.headline.length).toBeGreaterThan(5)
    expect(ab.systems).toContain('human-design')
  })
  it('bands spread across real pairs rather than piling into one', () => {
    const people = Array.from({ length: 24 }, (_, i) =>
      timed(new Date(Date.UTC(1960, 0, 1) + i * 517 * 86400000 + i * 3_600_000).toISOString()))
    const bands = new Set<string>()
    for (let i = 0; i < people.length; i++) for (let j = i + 1; j < people.length; j++) bands.add(personalityMatch(people[i], people[j])!.band)
    expect(bands.size).toBeGreaterThanOrEqual(2)
  })
})
