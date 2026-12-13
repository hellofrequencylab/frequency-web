import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { computeBirthSky } from './chart'
import { workTogether, workTogetherHeadline, type WorkPerson } from './work-together'

const timed = (iso: string, birthDate: string): WorkPerson => ({
  sky: computeBirthSky({ instantMs: Date.parse(iso), lat: 33.1, lng: -117.3 })!, birthDate,
})
const dated = (birthDate: string): WorkPerson => ({ sky: computeBirthSky({ date: birthDate })!, birthDate })

describe('workTogether', () => {
  it('reads all three systems for two timed charts, and is symmetric in score', () => {
    const a = timed('1985-06-15T14:30:00Z', '1985-06-15')
    const b = timed('1999-02-20T21:45:00Z', '1999-02-20')
    const ab = workTogether(a, b)!
    const ba = workTogether(b, a)!
    expect(ab.systems).toEqual(['western', 'human-design', 'chinese'])
    expect(ab.score).toBeCloseTo(ba.score, 6)
    expect(ab.score).toBeGreaterThanOrEqual(0)
    expect(ab.score).toBeLessThanOrEqual(1)
    expect(ab.humanDesign).toBeDefined()
    expect(ab.notes.length).toBeGreaterThan(0)
    expect(workTogetherHeadline(ab)).toBeTypeOf('string')
  })

  it('skips Human Design when either chart is date-only', () => {
    const w = workTogether(timed('1985-06-15T14:30:00Z', '1985-06-15'), dated('1990-07-04'))!
    expect(w.systems).toEqual(['western', 'chinese'])
    expect(w.humanDesign).toBeUndefined()
  })

  it('is null without both people', () => {
    expect(workTogether(null, dated('1990-07-04'))).toBeNull()
  })

  it('never reads a romance pair (owner 2026-12-13: no romantic matching on the Team tab)', () => {
    const src = readFileSync(join(__dirname, 'work-together.ts'), 'utf8')
    const pairs = src.slice(src.indexOf('const WORK_PAIRS'), src.indexOf(']\n\nfunction lonOf'))
    expect(pairs).not.toMatch(/'venus'|'mars'/)
    const people = ['1985-06-15T14:30:00Z', '1972-11-03T02:10:00Z', '1999-02-20T21:45:00Z', '2004-09-09T09:09:00Z']
      .map((iso) => timed(iso, iso.slice(0, 10)))
    for (const a of people) for (const b of people) {
      for (const n of workTogether(a, b)!.notes) expect(n.text).not.toMatch(/romanc|attract|love|sexual|partner/i)
    }
  })
})
