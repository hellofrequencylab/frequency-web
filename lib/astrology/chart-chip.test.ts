import { describe, it, expect } from 'vitest'
import { computeBirthSky } from './chart'
import { chartChip, chipLine, moonSureFromDate, stableAcross, TIME_WINDOW_MINUTES } from './chart-chip'

// A made-up timed birth (not a real person), and the same day date-only.
const INSTANT = Date.UTC(1990, 3, 10, 7, 45)
const timed = computeBirthSky({ instantMs: INSTANT, lat: 40.7, lng: -74 })!
const dateOnly = computeBirthSky({ date: '1990-04-10' })!

describe('chart chip', () => {
  it('names Sun, Moon, Rising and Human Design type for an exact timed chart, and nothing else', () => {
    const chip = chartChip(timed, { timeConfidence: 'exact' })!
    expect(chip.sun).toBe('aries')
    expect(chip.moon).not.toBeNull()
    expect(chip.rising).not.toBeNull()
    expect(chip.hdType).not.toBeNull()
    expect(Object.keys(chip).sort()).toEqual(['hdType', 'moon', 'rising', 'sun'])
    const line = chipLine(chip)!
    expect(line.startsWith('Aries Sun · ')).toBe(true)
    expect(line).not.toMatch(/Rat|Ox|Tiger|Rabbit|Dragon|Snake|Horse|Goat|Monkey|Rooster|Dog|Pig|Saturn|Uranus|Neptune|Pluto|19\d\d/)
  })

  it('never names Rising or Human Design from a date alone, and the Moon only when the day cannot move its sign', () => {
    const chip = chartChip(dateOnly, null)!
    expect(chip.rising).toBeNull()
    expect(chip.hdType).toBeNull()
    expect(chip.moon !== null).toBe(moonSureFromDate(dateOnly.personality.moon))
    expect(moonSureFromDate(15)).toBe(true)
    expect(moonSureFromDate(2)).toBe(false)
    expect(moonSureFromDate(29)).toBe(false)
  })

  it('with an "about right" time, keeps only what holds across the window', () => {
    const w = TIME_WINDOW_MINUTES * 60_000
    const edges = [computeBirthSky({ instantMs: INSTANT - w, lat: 40.7, lng: -74 }), computeBirthSky({ instantMs: INSTANT + w, lat: 40.7, lng: -74 })]
    const stable = stableAcross(timed, edges)
    // Rising moves a sign about every two hours, so three hours of window never holds it.
    expect(stable.rising).toBe(false)
    const chip = chartChip(timed, { timeConfidence: 'about', stable })!
    expect(chip.rising).toBeNull()
    expect(chip.moon !== null).toBe(stable.moon)
    expect(chip.hdType !== null).toBe(stable.hdType)
    // No stability record at all: nothing time-bound shows.
    expect(chartChip(timed, { timeConfidence: 'about', stable: null })).toEqual({ sun: 'aries', moon: null, rising: null, hdType: null })
  })

  it('a missing edge chart is not stable', () => {
    expect(stableAcross(timed, [null, timed])).toEqual({ moon: false, rising: false, hdType: false, profile: false })
    expect(chartChip(null, null)).toBeNull()
    expect(chipLine(null)).toBeNull()
  })
})
