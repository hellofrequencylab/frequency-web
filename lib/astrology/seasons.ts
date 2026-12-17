// SEASONS (Birth Chart Resonance M3, owner 2026-12-17; LIVE-4405). PURE, no clock: the caller passes today.
//
// Two small notes for a person's own chart: the solar return around their birthday (the Sun back where it was at
// birth), and the month's sky, which house of their chart the Sun is lighting now. With a birth time and city the
// houses count from the Rising sign (whole-sign houses); with a date only they count from the Sun sign. Read only
// for the person themselves, never shown to anyone else.

import { signFromLongitude } from './chart-data'
import type { BirthSky } from './sky-data'
import { SIGN_INFO, sunSign, type ZodiacSign } from './signs'

const ORDER = Object.keys(SIGN_INFO) as ZodiacSign[]

const HOUSE: [string, string][] = [
  ['how you show up', 'A good month to start something in your own name.'],
  ['money and what you value', 'A good month to look at what your time and work are worth.'],
  ['conversations and learning', 'A good month for the messages and short courses you have been putting off.'],
  ['home and roots', 'A good month to tend home and the people who feel like it.'],
  ['play and making things', 'A good month to make something for the joy of it.'],
  ['daily work and health', "A good month to tidy your routines and your body's rhythm."],
  ['partners and one-to-ones', 'A good month for the people you work with closely, one at a time.'],
  ['shared resources and deep work', 'A good month for the deep work and the shared money talk.'],
  ['big ideas and travel', 'A good month to study, teach or go somewhere new.'],
  ['career and public work', 'A good month to be seen for your work.'],
  ['friends, team and community', 'A good month to show up for your people and your Circles.'],
  ['rest and the quiet work behind the scenes', 'A good month to rest, reflect and close out the year.'],
]

const ORDINAL = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th', '11th', '12th']

const dayMs = (iso: string): number | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null
}

/** Days from today to the birthday this year (negative = it was N days ago), the nearest one either way. */
export function birthdayOffset(birthDate: string | null, today: string): number | null {
  const b = /^\d{4}-(\d{2})-(\d{2})$/.exec(birthDate ?? '')
  const now = dayMs(today)
  if (!b || now === null) return null
  const y = new Date(now).getUTCFullYear()
  const at = (year: number) => Date.UTC(year, Number(b[1]) - 1, Number(b[2]))
  const near = [at(y - 1), at(y), at(y + 1)].map((t) => Math.round((t - now) / 86_400_000))
  return near.reduce((best, d) => (Math.abs(d) < Math.abs(best) ? d : best))
}

/** The solar return note: a week before the birthday to three days after. Null otherwise. */
export function solarReturnNote(birthDate: string | null, today: string): string | null {
  const d = birthdayOffset(birthDate, today)
  if (d === null || d > 7 || d < -3) return null
  if (d === 0) return 'Your solar return is today: the Sun is back where it was when you were born. A good day to name what this year is for.'
  if (d > 0) return `Your solar return is in ${d} day${d === 1 ? '' : 's'}. A good week to look back on the year and name what the next one is for.`
  return `Your solar return was ${-d} day${d === -1 ? '' : 's'} ago. Your new year has started: what is it for?`
}

export interface MonthSky {
  sign: ZodiacSign
  house: number
  basis: 'rising' | 'sun'
  text: string
}

/** Which house of their chart the Sun is lighting now, and a line on what that season is good for. */
export function monthSkyNote(sky: BirthSky | null, today: string): MonthSky | null {
  if (!sky) return null
  const now = sunSign(today)
  if (!now) return null
  const basis = sky.angles ? 'rising' : 'sun'
  const from = signFromLongitude(sky.angles ? sky.angles.asc : sky.personality.sun)
  const house = ((ORDER.indexOf(now) - ORDER.indexOf(from) + 12) % 12) + 1
  const [theme, nudge] = HOUSE[house - 1]
  const counted = basis === 'sun' ? ' (counted from your Sun)' : ''
  return {
    sign: now,
    house,
    basis,
    text: `The Sun is in ${SIGN_INFO[now].label}, lighting your ${ORDINAL[house - 1]} house${counted}: ${theme}. ${nudge}`,
  }
}
