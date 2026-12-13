import { describe, it, expect } from 'vitest'
import { computeBirthSky } from './chart'
import { localBirthToUtc, parseBirthSky, SKY_BODIES } from './sky-data'
import { humanDesignFromSky } from './human-design'

const sep = (a: number, b: number) => {
  const d = Math.abs(a - b) % 360
  return d > 180 ? 360 - d : d
}

// Reference values from the Swiss Ephemeris (sweph, Moshier mode, true node, Placidus angles
// for New York 40.7128 N, 74.006 W), the library Onesky computes with. astronomy-engine is held
// to them here; a 300-instant sweep (1940 to 2010, random places) matched every Human Design
// gate, Type, Authority and Profile, with planets within 0.006 degrees and the node within 0.02.
const SWISS = [
  { iso: '1985-06-15T14:30:00Z', sun: 84.42, moon: 51.878, node: 47.868, pluto: 212.12, asc: 146.301, mc: 49.758,
    type: 'Generator', authority: 'Sacral', profile: '2/5', channels: ['2-14', '23-43'], cross: [12, 11, 36, 6] },
  { iso: '1972-11-03T02:10:00Z', sun: 220.758, moon: 188.025, node: 289.614, pluto: 183.312, asc: 109.664, mc: 1.017,
    type: 'Generator', authority: 'Sacral', profile: '4/6', channels: ['10-34', '10-57', '18-58', '24-61', '32-54', '34-57'], cross: [44, 24, 33, 19] },
  { iso: '1999-02-20T21:45:00Z', sun: 331.806, moon: 32.551, node: 142.104, pluto: 250.37, asc: 142.634, mc: 45.088,
    type: 'Manifesting Generator', authority: 'Emotional', profile: '2/4', channels: ['3-60', '4-63', '19-49', '20-34', '29-46', '30-41'], cross: [55, 59, 34, 20] },
  { iso: '2004-09-09T09:09:00Z', sun: 167.021, moon: 106.996, node: 33.271, pluto: 259.568, asc: 149.975, mc: 54.366,
    type: 'Projector', authority: 'Emotional', profile: '1/3', channels: ['26-44', '37-40', '39-55'], cross: [47, 22, 45, 26] },
]

describe('computeBirthSky against the Swiss Ephemeris', () => {
  for (const ref of SWISS) {
    it(ref.iso, () => {
      const sky = computeBirthSky({ instantMs: Date.parse(ref.iso), lat: 40.7128, lng: -74.006 })
      expect(sky?.precision).toBe('timed')
      expect(sep(sky!.personality.sun, ref.sun)).toBeLessThan(0.01)
      expect(sep(sky!.personality.moon, ref.moon)).toBeLessThan(0.01)
      expect(sep(sky!.personality.pluto, ref.pluto)).toBeLessThan(0.01)
      expect(sep(sky!.personality.northNode, ref.node)).toBeLessThan(0.05)
      expect(sep(sky!.angles!.asc, ref.asc)).toBeLessThan(0.02)
      expect(sep(sky!.angles!.mc, ref.mc)).toBeLessThan(0.02)
      // The Design Sun sits 88 degrees of arc before the birth Sun.
      expect(sep(sky!.design!.sun, sky!.personality.sun - 88)).toBeLessThan(0.001)
      const hd = humanDesignFromSky(sky)
      expect(hd).toMatchObject({ type: ref.type, authority: ref.authority, profile: ref.profile })
      expect(hd!.channels).toEqual(ref.channels)
      expect(hd!.incarnationCross).toEqual(ref.cross)
    })
  }

  it('a date-only sky has no design side or angles, and no Human Design', () => {
    const sky = computeBirthSky({ date: '1990-07-04' })
    expect(sky).toMatchObject({ v: 2, precision: 'date-only' })
    expect(sky!.design).toBeUndefined()
    expect(sky!.angles).toBeUndefined()
    expect(humanDesignFromSky(sky)).toBeNull()
    expect(Object.keys(sky!.personality).sort()).toEqual([...SKY_BODIES].sort())
  })

  it('rejects junk and round-trips through parseBirthSky', () => {
    expect(computeBirthSky({ date: '2001-02-30' })).toBeNull()
    expect(computeBirthSky({})).toBeNull()
    const sky = computeBirthSky({ instantMs: Date.parse('1985-06-15T14:30:00Z') })
    expect(sky!.angles).toBeUndefined()
    expect(parseBirthSky(JSON.parse(JSON.stringify(sky)))).toEqual(sky)
    expect(parseBirthSky({ v: 1 })).toBeNull()
    expect(parseBirthSky({ ...sky, personality: { sun: 1 } })).toBeNull()
  })
})

describe('localBirthToUtc', () => {
  it('applies the zone offset, including historical DST', () => {
    expect(localBirthToUtc('1985-06-15', '10:30', 'America/New_York')).toBe(Date.parse('1985-06-15T14:30:00Z'))
    expect(localBirthToUtc('1985-01-15', '10:30', 'America/New_York')).toBe(Date.parse('1985-01-15T15:30:00Z'))
    expect(localBirthToUtc('2000-03-01', '09:00', 'Asia/Kolkata')).toBe(Date.parse('2000-03-01T03:30:00Z'))
    expect(localBirthToUtc('1999-12-31', '23:15', 'UTC')).toBe(Date.parse('1999-12-31T23:15:00Z'))
  })
  it('returns null on bad input', () => {
    expect(localBirthToUtc('1985-02-30', '10:00', 'UTC')).toBeNull()
    expect(localBirthToUtc('1985-02-01', '25:00', 'UTC')).toBeNull()
    expect(localBirthToUtc('1985-02-01', '10:00', 'Not/AZone')).toBeNull()
  })
})
