import { describe, it, expect } from 'vitest'
import type { BirthSky } from '@/lib/astrology/sky-data'
import { humanDesignFromSky } from '@/lib/astrology/human-design'
import { birthdayLine, daysToBirthday, localTime, supportGuide } from './support'

// The concept's made-up sample teammate (Projector 1/3, Splenic), computed once by lib/astrology.
const SKY = {"v": 2, "precision": "timed", "instantMs": 639791100000, "personality": {"sun": 20.837, "moon": 210.228, "mercury": 39.963, "venus": 334.779, "mars": 322.572, "jupiter": 93.939, "saturn": 294.871, "uranus": 279.584, "neptune": 284.566, "pluto": 227.103, "northNode": 314.089}, "design": {"sun": 292.837, "moon": 139.209, "mercury": 283.298, "venus": 301.954, "mars": 258.344, "jupiter": 93.628, "saturn": 287.055, "uranus": 276.484, "neptune": 282.483, "pluto": 227.383, "northNode": 316.535}, "angles": {"asc": 166.789, "mc": 73.876}} as BirthSky

describe('supportGuide', () => {
  it('gives six guides that say where each comes from', () => {
    const g = supportGuide(SKY)!
    expect(g.map((s) => s.key)).toEqual(['ask', 'feedback', 'thanks', 'energy', 'growth', 'watch'])
    for (const s of g) {
      expect(s.lines.length).toBeGreaterThan(0)
      expect(s.from.length).toBeGreaterThan(0)
    }
  })
  it('leads with Human Design when there is a birth time', () => {
    const g = supportGuide(SKY)!
    expect(g[0].lines[0]).toMatch(/Invite them in/)
    expect(g[0].from).toEqual(['Projector', 'Splenic authority'])
    expect(g.find((s) => s.key === 'watch')!.lines[0]).toMatch(/Bitterness/)
  })
  it('says a mostly open chart soaks up the room, only when seven or more centers are open', () => {
    // A made-up single-channel chart: every body in gate 20 or gate 34, so only the 20-34 channel defines anything.
    const at = (lon: number) => Object.fromEntries(Object.keys(SKY.personality).map((k) => [k, lon]))
    const one = { ...SKY, personality: at(61), design: at(241) } as BirthSky
    for (const sky of [SKY, one]) {
      const open = humanDesignFromSky(sky)!.openCenters.length
      const energy = supportGuide(sky)!.find((s) => s.key === 'energy')!
      expect(energy.lines.some((l) => /Most of their chart is open/.test(l))).toBe(open >= 7)
      expect(energy.from.includes(`${open} of 9 centers open`)).toBe(open >= 7)
    }
  })
  it('falls back to the signs without one, and never reads the date-only Moon', () => {
    const g = supportGuide({ ...SKY, precision: 'date-only', design: undefined, angles: undefined })!
    expect(g[0].from[0]).toMatch(/^Mercury in /)
    expect(g.find((s) => s.key === 'thanks')!.from[0]).toBe('Sun in Aries')
  })
  it('is null without a sky', () => expect(supportGuide(null)).toBeNull())
})

describe('details', () => {
  it('shows a birthday with or without the year', () => {
    expect(birthdayLine('1990-04-10', false)).toBe('April 10')
    expect(birthdayLine('1990-04-10', true)).toBe('April 10, 1990')
    expect(birthdayLine(null, true)).toBeNull()
  })
  it('counts days to the next birthday, wrapping the year', () => {
    expect(daysToBirthday('1990-04-10', '2026-04-10')).toBe(0)
    expect(daysToBirthday('1990-04-12', '2026-04-10')).toBe(2)
    expect(daysToBirthday('1990-01-01', '2026-12-31')).toBe(1)
  })
  it('reads local time and ignores a bad zone', () => {
    expect(localTime('America/Los_Angeles', new Date('2026-12-14T17:00:00Z'))).toBe('9:00 AM')
    expect(localTime('Not/AZone', new Date())).toBeNull()
  })
})
