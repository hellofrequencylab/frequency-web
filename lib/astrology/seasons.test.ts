import { describe, it, expect } from 'vitest'
import { birthdayOffset, monthSkyNote, solarReturnNote } from './seasons'
import type { BirthSky } from './sky-data'

const P = { sun: 20, moon: 210, mercury: 40, venus: 334, mars: 322, jupiter: 94, saturn: 295, uranus: 280, neptune: 285, pluto: 227, northNode: 314 }

describe('solar return', () => {
  it('counts to the nearest birthday either way, across the new year', () => {
    expect(birthdayOffset('1990-01-02', '2026-12-30')).toBe(3)
    expect(birthdayOffset('1990-12-30', '2027-01-01')).toBe(-2)
    expect(birthdayOffset(null, '2026-12-30')).toBeNull()
  })
  it('speaks from a week before to three days after, and not otherwise', () => {
    expect(solarReturnNote('1990-12-17', '2026-12-17')).toMatch(/^Your solar return is today/)
    expect(solarReturnNote('1990-12-24', '2026-12-17')).toMatch(/in 7 days/)
    expect(solarReturnNote('1990-12-14', '2026-12-17')).toMatch(/was 3 days ago/)
    expect(solarReturnNote('1990-12-25', '2026-12-17')).toBeNull()
    expect(solarReturnNote('1990-12-13', '2026-12-17')).toBeNull()
  })
})

describe('the month sky', () => {
  it('counts houses from Rising when the chart has one', () => {
    // Rising in Libra (asc 190); mid-December Sun is in Sagittarius: 3rd house.
    const sky = { v: 2, precision: 'timed', instantMs: 0, personality: P, design: P, angles: { asc: 190, mc: 100 } } as BirthSky
    const m = monthSkyNote(sky, '2026-12-17')!
    expect(m).toMatchObject({ sign: 'sagittarius', house: 3, basis: 'rising' })
    expect(m.text).toMatch(/^The Sun is in Sagittarius, lighting your 3rd house: conversations and learning\./)
  })
  it('counts from the Sun sign with a date only, and says so', () => {
    const sky = { v: 2, precision: 'date-only', instantMs: 0, personality: P } as BirthSky
    const m = monthSkyNote(sky, '2026-12-17')!
    expect(m).toMatchObject({ house: 9, basis: 'sun' })
    expect(m.text).toContain('(counted from your Sun)')
    expect(monthSkyNote(null, '2026-12-17')).toBeNull()
  })
})
