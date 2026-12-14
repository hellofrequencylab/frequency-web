import { describe, expect, it } from 'vitest'
import { computeBirthSky } from '@/lib/astrology/chart'
import { deepPairReading, deepReading, environmentOf } from './team-depth'

const at = (iso: string) => computeBirthSky({ instantMs: Date.parse(iso), lat: 40.7, lng: -74 })
const a = { name: 'Ana Lee', sky: at('1985-03-10T09:00:00Z'), birthDate: '1985-03-10' }
const b = { name: 'Ben Ito', sky: at('1991-11-22T21:15:00Z'), birthDate: '1991-11-22' }

describe('deepReading', () => {
  it('reads working style, strengths, edges, communication and place', () => {
    const r = deepReading(a.sky, a.birthDate)!
    expect(r.map((s) => s.key)).toEqual(['style', 'strengths', 'edges', 'talk', 'place'])
    for (const s of r) for (const i of s.items) expect(i.text.length).toBeGreaterThan(5)
    expect(JSON.stringify(r)).not.toMatch(/venus|mars|undefined/i)
  })
  it('leads with plain labels, keeps the placement as the source, and never repeats a line', () => {
    const r = deepReading(a.sky, a.birthDate)!
    const items = r.flatMap((s) => s.items)
    for (const i of items) expect(i.label).not.toMatch(/^(Channel|Defined|Open) /)
    expect(items.filter((i) => i.source?.startsWith('Channel ')).every((i) => !/\d/.test(i.label))).toBe(true)
    const texts = items.map((i) => i.text)
    expect(new Set(texts).size).toBe(texts.length)
    expect(r.find((s) => s.key === 'talk')!.items.map((i) => i.label)).not.toContain('Defined Throat')
  })
  it('is null without a sky, and environment needs a birth time', () => {
    expect(deepReading(null, '1985-03-10')).toBeNull()
    expect(environmentOf(computeBirthSky({ date: '1985-03-10' })!)).toBeNull()
    expect(environmentOf(a.sky!)?.name).toMatch(/Caves|Markets|Kitchens|Mountains|Valleys|Shores/)
  })
})

describe('deepPairReading', () => {
  it('reads talk, decisions, energy and a working agreement, by first name, with no Venus or Mars', () => {
    const r = deepPairReading(a, b)!
    const keys = r.map((s) => s.key)
    expect(keys).toEqual(expect.arrayContaining(['talk', 'decide', 'energy']))
    const text = JSON.stringify(r)
    expect(text).toMatch(/Ana/)
    expect(text).toMatch(/Ben/)
    expect(text).not.toMatch(/venus|mars|undefined/i)
  })
  it('needs both skies', () => {
    expect(deepPairReading(a, { ...b, sky: null })).toBeNull()
  })
})
