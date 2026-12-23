import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildBirthRecord } from '@/lib/astrology/birth-input'
import { computeBirthSky } from '@/lib/astrology/chart'
import { CENTER_GATES, CHANNELS, GATE_CENTER } from '@/lib/astrology/human-design'
import { parseBirthSky, SKY_BODIES } from '@/lib/astrology/sky-data'
import type { MatchPrefs } from '@/lib/match/prefs'
import { SIGN_NAMES } from '@/lib/team/chart-art'
import { saveMyChartAction } from '@/app/(main)/profile/chart/actions'
import { prepareReport } from '@/app/(main)/spaces/[slug]/onesky/actions'
import { reportForPerson, reportSystems } from './client-report'
import { aspectRows, chartReport } from './details'
import { memberChart } from './member-chart'
import { oneskyReading } from './reading'

// Every person here is invented. The cities only supply coordinates and a time zone.
const saved = vi.hoisted(() => ({ row: null as Record<string, unknown> | null }))
vi.mock('@/lib/resonance/chart-flag', () => ({ chartResonanceMembersOn: () => true }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => 'local-member', getCallerProfile: async () => ({ id: 'local-member' }) }))
vi.mock('@/lib/team/profile', () => ({ isOnTeam: async () => false }))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ from: () => ({ upsert: async (row: Record<string, unknown>) => { saved.row = row; return { error: null } } }) }),
}))
vi.mock('@/lib/spaces/team-access', () => ({
  getCurrentTeamAccess: async (id: string) => id === 'studio-id' ? {
    actor: 'local-member',
    canManageMembers: true,
    space: { id, slug: 'sample-studio', name: 'Sample Studio', type: 'space' },
  } : null,
}))
vi.mock('@/lib/spaces/store', () => ({ getVisibleSpaceBySlug: async () => ({ id: 'studio-id', slug: 'sample-studio', name: 'Sample Studio', type: 'space' }) }))
vi.mock('@/lib/spaces/types', () => ({ isConsoleSpaceType: () => true }))

const people = [
  { name: 'Fixture A', date: '1985-06-15', time: '10:30', place: { label: 'New York', lat: 40.7128, lng: -74.006 },
    sun: 'Gemini', lifePath: 8, numbers: { birthday: 6, attitude: 3, maturity: 5 }, year: [1985, 'Yin', 'Wood', 'Ox'] },
  { name: 'Fixture B', date: '1972-11-03', time: '23:10', place: { label: 'Lisbon', lat: 38.7223, lng: -9.1393 },
    sun: 'Scorpio', lifePath: 6, numbers: { birthday: 3, attitude: 5, maturity: 9 }, year: [1972, 'Yang', 'Water', 'Rat'] },
  // Born the morning after the solar year turned (Li Chun fell on the evening of 3 February 2001, UTC).
  { name: 'Fixture C', date: '2001-02-04', time: '06:15', place: { label: 'Nairobi', lat: -1.2921, lng: 36.8219 },
    sun: 'Aquarius', lifePath: 9, numbers: { birthday: 4, attitude: 6, maturity: 4 }, year: [2001, 'Yin', 'Metal', 'Snake'] },
] as const

function timedReading(p: typeof people[number], about = false) {
  const built = buildBirthRecord({ date: p.date, time: p.time, place: p.place, timeConfidence: about ? 'about' : 'exact' })
  if ('error' in built) throw new Error(built.error)
  return oneskyReading(p.date, parseBirthSky(built.record.birth_sky), about)!
}
const dateOnly = (date: string) => oneskyReading(date, computeBirthSky({ date }))!
const signAt = (lon: number) => SIGN_NAMES[Math.floor((((lon % 360) + 360) % 360) / 30)]

describe('OneSky across four systems, with invented people', () => {
  it.each(people)('$name: astrology, numerology and Chinese zodiac match independent hand calculations', p => {
    const r = timedReading(p)
    expect(r.sun).toBe(p.sun)
    expect(r.numbers).toMatchObject({ lifePath: p.lifePath, ...p.numbers })
    expect([r.year!.year, r.year!.polarity, r.year!.element, r.year!.animal]).toEqual(p.year)
    expect(r.rising).toBeTruthy()
    expect(r.houses).toHaveLength(12)
    expect(r.houses[0].sign).toBe(r.rising)
    expect(r.wheel!.planets).toHaveLength(SKY_BODIES.length)
  })

  it.each(people)('$name: the Human Design chart is internally consistent', p => {
    const hd = timedReading(p).hd!
    expect(hd.activations).toHaveLength(26)
    for (const a of hd.activations) {
      expect(a.gate).toBeGreaterThanOrEqual(1)
      expect(a.gate).toBeLessThanOrEqual(64)
      expect(a.line).toBeGreaterThanOrEqual(1)
      expect(a.line).toBeLessThanOrEqual(6)
    }
    // Re-derive the defined channels and centers from the gates alone.
    const channels = CHANNELS.filter(([a, b]) => hd.gates.includes(a) && hd.gates.includes(b))
    expect(hd.channels.slice().sort()).toEqual(channels.map(([a, b]) => Math.min(a, b) + '-' + Math.max(a, b)).sort())
    const defined = new Set(channels.flatMap(([a, b]) => [GATE_CENTER[a], GATE_CENTER[b]]))
    expect(new Set(hd.definedCenters)).toEqual(defined)
    expect(hd.definedCenters.length + hd.openCenters.length).toBe(Object.keys(CENTER_GATES).length)
    expect(hd.type === 'Reflector').toBe(defined.size === 0)
    expect(['Generator', 'Manifesting Generator'].includes(hd.type)).toBe(defined.has('Sacral'))
    expect(hd.profile).toMatch(/^[1-6]\/[1-6]$/)
  })

  it('the personal explorer and the client report builder compute the same reading', async () => {
    for (const p of people) {
      for (const precision of ['exact', 'about'] as const) {
        saved.row = null
        expect(await saveMyChartAction({
          birthDate: p.date, birthTime: p.time, birthPlace: p.place, timeConfidence: precision,
          useChart: true, chartPublic: false, resonance: false,
        })).toHaveProperty('data')
        const prefs = {
          connectIntent: [], romanceMode: false, natalChart: null, astrologyOptIn: true, chartResonanceOptIn: false, chartPublic: false,
          birthData: saved.row!.birth_data, birthSky: parseBirthSky(JSON.parse(JSON.stringify(saved.row!.birth_sky))),
        } as unknown as MatchPrefs
        const personal = memberChart(prefs, false).reading
        const client = await prepareReport('sample-studio', { permission: true, date: p.date, time: p.time, precision, place: p.place })
        if ('error' in client) throw new Error(client.error)
        expect(client.reading).toEqual(personal)
        expect(reportForPerson(client.reading, [...reportSystems], '', '')!.text)
          .toBe(reportForPerson(personal!, [...reportSystems], '', '')!.text.replace('Personal reading', 'Client reading'))
      }
    }
    // Date only: the personal save leaves the time blank; the client form chooses "unknown".
    saved.row = null
    await saveMyChartAction({ birthDate: '1995-08-01', birthTime: '', birthPlace: null, timeConfidence: 'exact', useChart: true, chartPublic: false, resonance: false })
    const prefs = {
      connectIntent: [], romanceMode: false, natalChart: null, astrologyOptIn: true, chartResonanceOptIn: false, chartPublic: false,
      birthData: saved.row!.birth_data, birthSky: parseBirthSky(saved.row!.birth_sky),
    } as unknown as MatchPrefs
    const client = await prepareReport('sample-studio', { permission: true, date: '1995-08-01', time: '', precision: 'unknown', place: null })
    if ('error' in client) throw new Error(client.error)
    expect(client.reading).toEqual(memberChart(prefs, false).reading)
  })
})

describe('a missing birth time never implies a precise result', () => {
  beforeEach(() => { saved.row = null })

  it('gives no rising sign, angles, houses, house numbers or Human Design', () => {
    for (const date of ['1995-08-01', '1972-11-03', '2001-02-03', '1990-03-21']) {
      const r = dateOnly(date)
      expect([r.timed, r.approximate, r.rising, r.hd, r.body]).toEqual([false, false, null, null, null])
      expect(r.axes).toEqual([])
      expect(r.houses).toEqual([])
      expect(r.wheel!.planets.every(p => p.house === null)).toBe(true)
      expect(r.themes.some(t => t.system === 'Human Design')).toBe(false)
      const text = chartReport(r)
      expect(text).toContain('Date only')
      expect(text).not.toMatch(/Rising|Midheaven|Descendant|House \d|### Houses|Type ·|Profile ·|Authority ·/)
      const report = reportForPerson(r, [...reportSystems], '', '')!
      expect(report.sections.map(s => s.title)).toEqual(['Astrology', 'Numerology', 'Chinese zodiac'])
      expect(report.text).not.toMatch(/Rising|House \d|Human Design/)
    }
  })

  it('prints no degrees, minutes or orbs, and leaves the Moon off the wheel', () => {
    const r = dateOnly('1995-08-01')
    const text = chartReport(r)
    expect(text).not.toMatch(/\d°|′|orb/)
    expect(r.wheel!.planets.some(p => p.key === 'moon')).toBe(false)
    expect(r.wheel!.aspects.some(a => a.a === 'moon' || a.b === 'moon')).toBe(false)
    expect(aspectRows(r.wheel!, '', false).every(row => !/\d/.test(row.aspect))).toBe(true)
    // A timed chart keeps its precision.
    const timed = chartReport(timedReading(people[0]))
    expect(timed).toMatch(/Sun · Gemini \d+°\d\d′ · House \d+/)
    expect(timed).toMatch(/° orb/)
  })

  it('names a sign only when it holds from the first to the last minute of that date', () => {
    let unsureMoons = 0
    for (let day = 0; day < 75; day++) {
      const date = new Date(Date.UTC(1988, 0, 10 + day)).toISOString().slice(0, 10)
      const start = Date.parse(date + 'T00:00:00Z')
      const edges = [computeBirthSky({ instantMs: start })!, computeBirthSky({ instantMs: start + 86_400_000 })!]
      const r = dateOnly(date)
      const named: [string, string | null][] = [['sun', r.sun], ['moon', r.moon]]
      for (const [body, sign] of named) {
        if (sign === null) continue
        for (const edge of edges) expect(signAt(edge.personality[body as 'sun' | 'moon']), date + ' ' + body).toBe(sign)
      }
      if (r.moon === null) unsureMoons++
      const lines = chartReport(r).split('\n')
      for (const planet of r.wheel!.planets) {
        const line = lines.find(l => l.startsWith('- ' + planet.name + ' · '))!
        const stable = edges.every(edge => signAt(edge.personality[planet.key]) === planet.sign)
        if (!stable) expect(line, date + ' ' + planet.name).not.toContain(planet.sign)
      }
      const moonLine = lines.find(l => l.startsWith('- Moon · '))!
      if (r.moon === null) for (const sign of SIGN_NAMES) expect(moonLine).not.toContain(sign)
    }
    // Over 75 days the Moon crosses about 33 sign boundaries, so many days must be left unnamed.
    expect(unsureMoons).toBeGreaterThan(20)
  })

  it('does not pick a Sun sign on the day the Sun changes sign', () => {
    // The Sun entered Aries late on 20 March 1990 (UTC), so either date could be Pisces or Aries.
    for (const date of ['1990-03-20', '1990-03-21']) {
      const r = dateOnly(date)
      expect(r.sun).toBeNull()
      expect(r.themes.some(t => t.system === 'Astrology')).toBe(false)
      expect(chartReport(r)).not.toMatch(/Sun · (Pisces|Aries)/)
    }
    expect(dateOnly('1990-03-25').sun).toBe('Aries')
  })

  it('does not pick a Chinese year on the day the solar year turns', () => {
    const turning = dateOnly('2001-02-03')
    expect(turning.year).toBeNull()
    expect(turning.yearEither!.map(y => y.animal)).toEqual(['Dragon', 'Snake'])
    expect(turning.themes.some(t => t.system === 'Chinese zodiac')).toBe(false)
    expect(turning.recurring.every(row => !row.sources.includes('Chinese zodiac'))).toBe(true)
    const text = chartReport(turning)
    expect(text).toContain('Yang Metal Dragon or Yin Metal Snake')
    expect(text).toContain('birth time')
    expect(reportForPerson(turning, ['Chinese zodiac'], '', '')!.text).toContain('Yang Metal Dragon or Yin Metal Snake')
    // Well clear of the turn, and with a birth time on the day itself, the year is stated.
    expect(dateOnly('2001-01-20').year).toMatchObject({ animal: 'Dragon', year: 2000 })
    expect(dateOnly('2001-02-20').year).toMatchObject({ animal: 'Snake', year: 2001 })
    expect(timedReading(people[2]).yearEither).toBeNull()
  })

  it('an approximate time is always labelled, and a time without a city stays date only', () => {
    const about = timedReading(people[1], true)
    expect(about.approximate).toBe(true)
    expect(chartReport(about)).toContain('Approximate time')
    expect(reportForPerson(about, ['Human Design'], '', '')!.text).toContain('Approximate birth time')
    const built = buildBirthRecord({ date: '1972-11-03', time: '23:10' })
    if ('error' in built) throw new Error(built.error)
    const noCity = oneskyReading('1972-11-03', parseBirthSky(built.record.birth_sky))!
    expect([noCity.timed, noCity.rising, noCity.hd]).toEqual([false, null, null])
    expect(noCity.houses).toEqual([])
  })
})
