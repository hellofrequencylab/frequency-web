import { describe, expect, it } from 'vitest'
import { buildBirthRecord } from '@/lib/astrology/birth-input'
import { parseBirthSky } from '@/lib/astrology/sky-data'
import type { BirthData } from '@/lib/match/prefs'
import { oneskySummary, type OneskySummary, type OneskySummaryRequest } from './summary'

// THE CONTRACT TEST for the opt-in summary. Producer: lib/onesky/summary.ts (Path B).
// Consumers: Team (Path A) and Energy Matrix. Invented birth details throughout.
const place = { label: 'Lisbon', lat: 38.7223, lng: -9.1393 }
function subject(input: Parameters<typeof buildBirthRecord>[0], sharing: BirthData['teamSharing'] | 'unset' = 'shared') {
  const built = buildBirthRecord(input)
  if ('error' in built) throw new Error(built.error)
  const birthData = { ...built.record.birth_data }
  if (sharing !== 'unset') birthData.teamSharing = sharing
  return { astrologyOptIn: true, birthData, birthSky: parseBirthSky(JSON.parse(JSON.stringify(built.record.birth_sky))) }
}
const timed = { date: '1972-11-03', time: '23:10', place }
const team = (s: OneskySummaryRequest['subject'], more: Partial<OneskySummaryRequest> = {}) =>
  oneskySummary({ audience: 'team', subject: s, viewerIsSubject: false, subjectOnTeam: true, ...more })
const keys: (keyof OneskySummary)[] = ['v', 'audience', 'precision', 'sun', 'moon', 'rising', 'humanDesignType', 'themes']

describe('the opt-in OneSky summary for Team and Energy Matrix', () => {
  it('is exactly eight typed fields and nothing else', () => {
    const summary = team(subject(timed))!
    expect(Object.keys(summary).sort()).toEqual([...keys].sort())
    expect(summary).toMatchObject({ v: 1, audience: 'team', precision: 'timed', sun: 'Scorpio' })
    for (const field of ['moon', 'rising', 'humanDesignType'] as const) expect(typeof summary[field]).toBe('string')
    expect(summary.themes.every(theme => /^[a-z]+$/.test(theme))).toBe(true)
    expect(Object.isFrozen(summary)).toBe(true)
  })

  it('carries no raw birth data in any precision', () => {
    const s = subject(timed)
    const variants = [s, subject({ ...timed, timeConfidence: 'about' }), subject({ date: timed.date })]
    for (const each of variants) {
      for (const summary of [team(each), oneskySummary({ audience: 'energy-matrix', subject: each, viewerIsSubject: true })]) {
        const text = JSON.stringify(summary)
        const raw = ['1972', '11-03', '23:10', 'Lisbon', '38.72', '9.13', 'Europe', String(s.birthSky!.instantMs)]
        for (const piece of raw) expect(text, piece).not.toContain(piece)
        // The Chinese year and the numerology numbers stay out: with a rough age they narrow down a birth date.
        expect(text).not.toMatch(/\b(Rat|Ox|Tiger|Rabbit|Dragon|Snake|Horse|Goat|Monkey|Rooster|Dog|Pig|Life Path)\b/)
        expect(Object.keys(summary!).sort()).toEqual([...keys].sort())
        // No number other than the contract version: no degrees, longitudes, life path or year.
        expect(text.replace('"v":1', '')).not.toMatch(/\d/)
      }
    }
  })

  it('Team needs the member to use the chart, to choose sharing, and to hold a current Team seat', () => {
    const shared = subject(timed)
    expect(team(shared)).not.toBeNull()
    expect(team(subject(timed, 'private'))).toBeNull()
    // An unset choice is not consent, even though older Team records are shown that way elsewhere.
    expect(team(subject(timed, 'unset'))).toBeNull()
    expect(team(shared, { subjectOnTeam: false })).toBeNull()
    expect(team(shared, { subjectOnTeam: undefined })).toBeNull()
    expect(team({ ...shared, astrologyOptIn: false })).toBeNull()
    // The member's own preview gets no more than a teammate would.
    expect(team(subject(timed, 'private'), { viewerIsSubject: true })).toBeNull()
  })

  it('Energy Matrix is for the member alone', () => {
    const s = subject(timed, 'private')
    expect(oneskySummary({ audience: 'energy-matrix', subject: s, viewerIsSubject: true })).toMatchObject({ audience: 'energy-matrix', sun: 'Scorpio' })
    expect(oneskySummary({ audience: 'energy-matrix', subject: s, viewerIsSubject: false })).toBeNull()
    expect(oneskySummary({ audience: 'energy-matrix', subject: s, viewerIsSubject: false, subjectOnTeam: true })).toBeNull()
  })

  it('withdrawing consent or removing birth details ends the summary at once', () => {
    const s = subject(timed)
    expect(team(s)).not.toBeNull()
    expect(team({ ...s, birthData: { ...s.birthData, teamSharing: 'private' } })).toBeNull()
    // A stale sky left behind after opting out is ignored.
    expect(team({ ...s, astrologyOptIn: false })).toBeNull()
    expect(team({ astrologyOptIn: false, birthData: null, birthSky: null })).toBeNull()
    expect(team({ astrologyOptIn: true, birthData: null, birthSky: s.birthSky })).toBeNull()
    expect(team({ astrologyOptIn: true, birthData: s.birthData, birthSky: null })).toBeNull()
  })

  it('refuses any other audience or a malformed request', () => {
    const s = subject(timed)
    for (const audience of ['public', 'space', 'client', '', undefined]) {
      expect(oneskySummary({ audience: audience as never, subject: s, viewerIsSubject: true, subjectOnTeam: true })).toBeNull()
    }
    expect(oneskySummary(undefined as never)).toBeNull()
    expect(oneskySummary({ audience: 'team' } as never)).toBeNull()
    expect(oneskySummary({ audience: 'team', subject: { astrologyOptIn: 'yes' as never, birthData: s.birthData, birthSky: s.birthSky }, viewerIsSubject: false, subjectOnTeam: true })).toBeNull()
  })

  it('a missing or uncertain birth time never yields a rising sign or Human Design type', () => {
    const dateOnly = team(subject({ date: timed.date }))!
    expect(dateOnly).toMatchObject({ precision: 'date-only', rising: null, humanDesignType: null, sun: 'Scorpio' })
    const noCity = team(subject({ date: timed.date, time: timed.time }))!
    expect(noCity).toMatchObject({ precision: 'date-only', rising: null, humanDesignType: null })
    // On a day the Sun changes sign, a date alone names no Sun sign.
    expect(team(subject({ date: '1990-03-21' }))!.sun).toBeNull()

    const about = subject({ ...timed, timeConfidence: 'about' })
    const unstable = { ...about, birthData: { ...about.birthData, stable: { moon: false, rising: false, hdType: false, profile: false } } }
    expect(team(unstable)).toMatchObject({ precision: 'approximate', moon: null, rising: null, humanDesignType: null })
    const stable = { ...about, birthData: { ...about.birthData, stable: { moon: true, rising: true, hdType: true, profile: true } } }
    expect(team(stable)).toMatchObject({ precision: 'approximate', rising: team(subject(timed))!.rising, humanDesignType: team(subject(timed))!.humanDesignType })
    // An approximate time with no stability record is treated as unsure.
    expect(team({ ...about, birthData: { ...about.birthData, stable: null } })).toMatchObject({ rising: null, humanDesignType: null })
  })
})
