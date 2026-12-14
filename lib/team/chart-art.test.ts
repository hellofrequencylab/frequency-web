import { describe, it, expect } from 'vitest'
import { CENTER_GATES, CENTERS, humanDesignFromSky } from '@/lib/astrology/human-design'
import type { BirthSky } from '@/lib/astrology/sky-data'
import { GATE_SPOTS, TIGHT_ORB, bodygraphArt, wheelArt, wheelAspects } from './chart-art'

// A made-up teammate (the concept's sample), computed once by lib/astrology and frozen here.
const SKY = {"v": 2, "precision": "timed", "instantMs": 639791100000, "personality": {"sun": 20.837, "moon": 210.228, "mercury": 39.963, "venus": 334.779, "mars": 322.572, "jupiter": 93.939, "saturn": 294.871, "uranus": 279.584, "neptune": 284.566, "pluto": 227.103, "northNode": 314.089}, "design": {"sun": 292.837, "moon": 139.209, "mercury": 283.298, "venus": 301.954, "mars": 258.344, "jupiter": 93.628, "saturn": 287.055, "uranus": 276.484, "neptune": 282.483, "pluto": 227.383, "northNode": 316.535}, "angles": {"asc": 166.789, "mc": 73.876}} as BirthSky

describe('the wheel', () => {
  const art = wheelArt(SKY)
  it('puts Rising on the left and the Midheaven in the top half', () => {
    const rising = art.angles.find((a) => a.key === 'asc')!
    const mc = art.angles.find((a) => a.key === 'mc')!
    expect(rising.x).toBeLessThan(art.cx - art.rings.outer)
    expect(Math.abs(rising.y - art.cx)).toBeLessThan(1)
    expect(mc.y).toBeLessThan(art.cx)
  })
  it('runs the signs counterclockwise: the sign after Rising sits below it', () => {
    const asc = SKY.angles!.asc
    const first = Math.floor(asc / 30)
    const next = art.signs[(first + 1) % 12]
    expect(next.y).toBeGreaterThan(art.cx)
    expect(next.x).toBeLessThan(art.cx)
  })
  it('never stacks one planet glyph on another, even in a tight cluster', () => {
    // Four bodies within 18 degrees and three more within 12: the old pairwise nudge left two of them stacked.
    const crowd = { ...SKY, personality: { ...SKY.personality, jupiter: 223.2, northNode: 234.6, pluto: 237.8, moon: 241.0, saturn: 337.2, mercury: 345.3, mars: 348.6 } } as BirthSky
    const ps = wheelArt(crowd).planets
    for (let i = 0; i < ps.length; i++)
      for (let j = i + 1; j < ps.length; j++) expect(Math.hypot(ps[i].x - ps[j].x, ps[i].y - ps[j].y)).toBeGreaterThan(30)
  })
  it('keeps the house numbers in their own band, clear of the aspect lines', () => {
    for (const h of art.houses) {
      const r = Math.hypot(h.x - art.cx, h.y - art.cx)
      expect(r).toBeGreaterThan(art.rings.house)
      expect(r).toBeLessThan(art.rings.aspect)
    }
    for (const p of art.planets) expect(Math.hypot(p.dotX - art.cx, p.dotY - art.cx)).toBeLessThan(art.rings.house)
    expect(art.cusps).toHaveLength(12)
  })
  it('counts houses by whole signs from Rising', () => {
    const sun = art.planets.find((p) => p.key === 'sun')!
    expect(sun.sign).toBe('Aries')
    expect(sun.house).toBe(8) // Virgo Rising: Aries is the eighth sign on
  })
  it('flags only aspects within the tight orb', () => {
    expect(art.aspects.length).toBeGreaterThan(0)
    for (const a of art.aspects) expect(a.tight).toBe(a.orb <= TIGHT_ORB)
    expect(art.aspects.some((a) => !a.tight)).toBe(true)
    expect(wheelAspects(SKY.personality).every((a, i, all) => i === 0 || all[i - 1].orb <= a.orb)).toBe(true)
  })
  it('keeps glyphs apart', () => {
    for (const p of art.planets) for (const q of art.planets) if (p !== q) expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThan(20)
  })
  it('leaves Rising and houses off without a birth time', () => {
    const dateOnly = wheelArt({ ...SKY, precision: 'date-only', angles: undefined, design: undefined })
    expect(dateOnly.timed).toBe(false)
    expect(dateOnly.angles).toHaveLength(0)
    expect(dateOnly.houses).toHaveLength(0)
    expect(dateOnly.planets.every((p) => p.house === null)).toBe(true)
  })
})

describe('the bodygraph', () => {
  it('places all 64 gates, each in its own center', () => {
    expect(GATE_SPOTS.size).toBe(64)
    for (const c of CENTERS) for (const g of CENTER_GATES[c]) expect(GATE_SPOTS.get(g)?.center).toBe(c)
  })
  it('draws every active gate and every defined channel from the chart', () => {
    const hd = humanDesignFromSky(SKY)!
    const art = bodygraphArt(hd)
    expect(art.gates.map((g) => g.gate).sort((a, b) => a - b)).toEqual([...new Set(hd.gates)].sort((a, b) => a - b))
    expect(art.gates.length + art.quiet.length).toBe(64)
    expect(art.centers.filter((c) => c.defined).map((c) => c.id).sort()).toEqual([...hd.definedCenters].sort())
    expect(art.strokes.filter((s) => s.width === 6)).toHaveLength(hd.channels.length * 2)
    expect(art.rails).toHaveLength(36)
  })
  it('fits in its frame', () => {
    const art = bodygraphArt(humanDesignFromSky(SKY)!)
    for (const g of art.gates) {
      expect(g.x).toBeGreaterThan(0)
      expect(g.x).toBeLessThan(art.width)
      expect(g.y).toBeGreaterThan(0)
      expect(g.y).toBeLessThan(art.height)
    }
  })
})
