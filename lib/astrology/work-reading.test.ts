import { describe, it, expect } from 'vitest'
import { computeBirthSky } from './chart'
import { wholeSignHouse, workReading } from './work-reading'

describe('wholeSignHouse', () => {
  it('counts signs from the rising sign', () => {
    expect(wholeSignHouse(5, 10)).toBe(1) // same sign as the Ascendant
    expect(wholeSignHouse(35, 10)).toBe(2)
    expect(wholeSignHouse(355, 10)).toBe(12)
    expect(wholeSignHouse(10, 290)).toBe(4) // Capricorn rising, Aries is the 4th
  })
})

describe('workReading', () => {
  it('a timed sky with a place reads every work part, with houses', () => {
    const sky = computeBirthSky({ instantMs: Date.parse('1985-06-15T14:30:00Z'), lat: 40.7128, lng: -74.006 })
    const r = workReading(sky, '1985-06-15')!
    expect(r.hasHouses).toBe(true)
    expect(r.parts.map((p) => p.key)).toEqual([
      'northNode', 'southNode', 'midheaven', 'house10', 'house6',
      'sun', 'moon', 'mercury', 'saturn', 'jupiter', 'drive',
      'hdType', 'hdAuthority', 'hdProfile', 'chinese',
    ])
    const nn = r.parts.find((p) => p.key === 'northNode')!
    // Swiss Ephemeris true node 47.868 = Taurus; Leo rising (Asc 146.3) puts Taurus in the 10th.
    expect(nn.value).toBe('Taurus, 10th house')
    expect(nn.text).toMatch(/^growth path: .+, especially in career and public role$/)
    expect(r.parts.find((p) => p.key === 'southNode')!.value).toBe('Scorpio, 4th house')
    expect(r.parts.find((p) => p.key === 'midheaven')!.value).toBe('Taurus')
    expect(r.parts.find((p) => p.key === 'house10')!.value).toBe('Taurus, ruled by Venus in the 10th')
    for (const p of r.parts) {
      expect(p.text.length).toBeGreaterThan(5)
      expect(p.text).not.toMatch(/—|romanc|attract|sexual/i)
    }
  })

  it('a date-only sky leaves out houses, the Midheaven and the Moon rather than guess', () => {
    const r = workReading(computeBirthSky({ date: '1990-07-04' }), '1990-07-04')!
    expect(r.hasHouses).toBe(false)
    expect(r.parts.map((p) => p.key)).toEqual(['northNode', 'southNode', 'sun', 'mercury', 'saturn', 'jupiter', 'drive', 'chinese'])
    expect(r.parts[0].value).not.toMatch(/house/)
  })
})
