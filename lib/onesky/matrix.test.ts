import { describe, expect, it } from 'vitest'
import { buildBirthRecord } from '@/lib/astrology/birth-input'
import { parseBirthSky } from '@/lib/astrology/sky-data'
import type { MatchPrefs } from '@/lib/match/prefs'
import { wheelArt, wheelAspects } from '@/lib/team/chart-art'
import { aspectRows, centerRows, channelRows, chartReport, position } from './details'
import { memberChart } from './member-chart'
import { oneskyReading } from './reading'

const date = '1985-06-15'
const place = { label: 'New York', lat: 40.7128, lng: -74.006 }
const timed = { date, place, time: '10:30' }
function build(input: Parameters<typeof buildBirthRecord>[0]) {
  const result = buildBirthRecord(input)
  if ('error' in result) throw new Error(result.error)
  const sky = parseBirthSky(result.record.birth_sky)!
  return {
    sky, birth: result.record.birth_data,
    r: oneskyReading(input.date, sky, input.timeConfidence === 'about')!,
  }
}

describe('Energy Matrix and Onesky', () => {
  it('reproduces the dated New York reference, including houses and channels', () => {
    const { sky, r } = build(timed)
    expect(sky.instantMs).toBe(Date.parse('1985-06-15T14:30:00Z'))
    expect(r).toMatchObject({
      sun: 'Gemini', moon: 'Taurus', rising: 'Leo',
      hd: { type: 'Generator', profile: '2/5', authority: 'Sacral' },
      numbers: { lifePath: 8 }, year: { element: 'Wood', animal: 'Ox' },
    })
    expect(r.axes).toHaveLength(4)
    expect(r.houses).toHaveLength(12)
    for (const planet of r.wheel!.planets) expect(r.houses[planet.house! - 1].sign).toBe(planet.sign)
    expect(centerRows(r.hd!)).toHaveLength(9)
    const channels = channelRows(r.hd!)
    expect(channels.length).toBeGreaterThan(0)
    for (const channel of channels) {
      expect(channel.activations).toHaveLength(2)
      for (const gate of channel.activations) expect(gate.sources.length).toBeGreaterThan(0)
    }
    const report = chartReport(r)
    for (const label of ['Astrology', 'Human Design', 'Numerology', 'Chinese zodiac']) expect(report).toContain('## ' + label)
    for (const raw of [date, timed.time, place.label, String(place.lat), String(place.lng)]) expect(report).not.toContain(raw)
  })

  it('maps equivalent local times to the same sky with location-specific angles', () => {
    const east = build(timed)
    const west = build({ date, time: '07:30', place: { label: 'Los Angeles', lat: 34.05, lng: -118.24 } })
    expect(west.sky.personality).toEqual(east.sky.personality)
    expect(west.sky.angles).not.toEqual(east.sky.angles)
    expect(west.r.hd).toEqual(east.r.hd)
  })

  it('rejects impossible calendar dates, skipped clock times and unusable coordinates', () => {
    expect(buildBirthRecord({ date: '2023-02-29' })).toHaveProperty('error')
    expect(buildBirthRecord({ place, date: '2024-03-10', time: '02:30' })).toHaveProperty('error')
    expect(buildBirthRecord({ ...timed, place: { ...place, lat: -91 } })).toHaveProperty('error')
  })

  it('keeps uncertain times explicit and never invents missing angles or a design', () => {
    const { r } = build({ ...timed, timeConfidence: 'about' })
    expect(r.approximate).toBe(true)
    expect(chartReport(r)).toContain('Approximate time')
    const missing = build({ date, time: '10:30' }).r
    expect(missing.hd).toBeNull()
    expect(missing.axes).toHaveLength(0)
    expect(missing.houses).toHaveLength(0)
    expect(chartReport(missing)).toContain('Date only')
  })

  it('includes conjunctions through 0° and filters to the selected body', () => {
    const { sky } = build(timed)
    const personality = { ...sky.personality, sun: 359, moon: 1 }
    const aspects = wheelAspects(personality)
    expect(aspects).toContainEqual({ a: 'sun', b: 'moon', kind: 'conjunction', orb: 2 })
    const rows = aspectRows(wheelArt({ ...sky, personality }), 'sun')
    expect(rows.some(row => row.aspect.startsWith('conjunction'))).toBe(true)
    expect(rows.every(row => row.pair.includes('Sun'))).toBe(true)
    expect(position({ sign: 'Aries', lon: 29.9999 })).toBe('Aries 29°59′')
  })

  it('separates the preview, Team sharing and personal use', () => {
    const { sky, birth } = build(timed)
    const prefs: MatchPrefs = {
      connectIntent: [], romanceMode: false, natalChart: null, birthSky: sky, birthData: { ...birth, teamSharing: 'private' },
      astrologyOptIn: true, chartResonanceOptIn: false, chartPublic: true, housingChartOptIn: false,
    }
    const privateChart = memberChart(prefs, true)
    expect(privateChart.initial.teamSharing).toBe(false)
    expect(privateChart.chip).toContain('Gemini')
    expect(memberChart({ ...prefs, chartPublic: false }, true).chip).toBeNull()
    expect(memberChart(prefs, false).initial.teamSharing).toBeUndefined()
    expect(memberChart({ ...prefs, astrologyOptIn: false }, true)).toMatchObject({
      sky: null, chip: null, reading: null, initial: { chartPublic: false, teamSharing: false, resonance: false },
    })
  })
})
