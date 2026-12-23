import { describe, expect, it } from 'vitest'
import { computeBirthSky } from '@/lib/astrology/chart'
import { birthNumbers, oneskyReading } from './reading'

describe('Onesky', () => {
  it('preserves a final master number and all four stages', () => {
    expect(birthNumbers('1995-08-01')).toEqual({
      lifePath: 33, total: 33, birthday: 1, attitude: 9, maturity: 7,
      pinnacles: [9, 7, 7, 5], challenges: [7, 5, 2, 2],
    })
    expect(birthNumbers('2000-01-08')?.lifePath).toBe(11)
    expect(birthNumbers('1990-01-02')?.lifePath).toBe(22)
    expect(birthNumbers('2023-02-29')).toBeNull()
    expect(birthNumbers('2024-02-29')).not.toBeNull()
  })
  it('keeps date-only charts date-only and respects the solar year', () => {
    const date = '2024-02-01'
    const r = oneskyReading(date, computeBirthSky({ date }))
    expect(r?.year?.animal).toBe('Rabbit')
    expect(r?.body).toBeNull()
    expect(r?.rising).toBeNull()
    expect(r?.wheel?.planets.every(p => p.house === null)).toBe(true)
    expect(oneskyReading(date, null)?.themes).toHaveLength(1)
    expect(oneskyReading('bad-date', null)).toBeNull()
  })
  it('uses the timed sky once, with distinct sources and no raw birth data in the reading', () => {
    const s = computeBirthSky({ instantMs: Date.parse('1985-06-15T14:30:00Z'), lat: 40.7128, lng: -74.006 })
    const r = oneskyReading('1985-06-15', s, true)!
    expect(r.approximate).toBe(true)
    expect(r.rising).toBe('Leo')
    expect(r.hd).toMatchObject({ type: 'Generator', profile: '2/5', authority: 'Sacral' })
    expect(r.themes).toHaveLength(4)
    expect(r.body?.centers).toHaveLength(9)
    expect(r.recurring.every(t => new Set(t.sources).size > 1)).toBe(true)
    expect(JSON.stringify(r)).not.toContain('1985-06-15')
    expect(r).not.toHaveProperty('instantMs')
  })
  it('only highlights independent system overlaps', () => {
    const date = '1995-08-01'
    const r = oneskyReading(date, computeBirthSky({ date }))!
    expect(r.recurring).toEqual([])
    const repeat = '2022-04-08'
    const other = oneskyReading(repeat, computeBirthSky({ date: repeat }))!
    expect(other.recurring).toContainEqual({theme:'leadership', sources:['Astrology','Chinese zodiac']})
  })
})

