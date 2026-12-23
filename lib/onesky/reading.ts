// The focused Onesky reading uses the member's stored Frequency sky (ADR-2020).
// Date arithmetic and the four sets of symbolic correspondences follow the original
// energetics project. Overlaps here count distinct systems, never a compatibility score.
import { moonSureFromDate } from '@/lib/astrology/chart-chip'
import { chineseYear } from '@/lib/astrology/chinese-zodiac'
import { humanDesignFromSky } from '@/lib/astrology/human-design'
import { SKY_BODIES, norm360, type BirthSky, type SkyBody } from '@/lib/astrology/sky-data'
import { SIGN_NAMES, bodygraphArt, wheelArt } from '@/lib/team/chart-art'

function sum(n: number) {
  return [...String(n)].reduce((total, digit) => total + Number(digit), 0)
}

function reduce(n: number, masters = true): number {
  while (n > 9 && !(masters && [11, 22, 33].includes(n))) n = sum(n)
  return n
}

export function birthNumbers(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null
  const at = new Date(date + 'T00:00:00Z')
  if (!Number.isFinite(at.valueOf()) || at.toISOString().slice(0, 10) !== date) return null
  const [year, month, day] = date.split('-').map(Number)
  const [y, m, d] = [year, month, day].map(n => reduce(n, false))
  const total = sum(year) + sum(month) + sum(day)
  const lifePath = reduce(total)
  const birthday = reduce(day)
  const p1 = reduce(m + d)
  const p2 = reduce(d + y)
  const c1 = Math.abs(m - d)
  const c2 = Math.abs(d - y)
  return {
    total, lifePath, birthday, attitude: p1, maturity: reduce(lifePath + birthday),
    pinnacles: [p1, p2, reduce(p1 + p2), reduce(m + y)],
    challenges: [c1, c2, Math.abs(c1 - c2), Math.abs(m - y)],
  }
}

const solarThemes = [
  ['leadership', 'exploration'], ['structure', 'nurture'], ['communication', 'exploration'],
  ['nurture', 'sensitivity'], ['sovereignty', 'play'], ['analysis', 'service', 'discipline'],
  ['devotion', 'vision'], ['transformation', 'sovereignty'], ['exploration', 'vision'],
  ['structure', 'discipline'], ['vision', 'exploration'], ['intuition', 'sensitivity', 'devotion'],
]
const typeThemes = {
  Manifestor: ['leadership', 'transformation'], Generator: ['service', 'nurture'],
  'Manifesting Generator': ['leadership', 'service'], Projector: ['vision', 'analysis'],
  Reflector: ['intuition', 'sensitivity'],
}
const numberThemes: Record<number, string> = {
  1: 'leadership', 2: 'sensitivity', 3: 'communication', 4: 'structure', 5: 'exploration',
  6: 'nurture', 7: 'analysis', 8: 'sovereignty', 9: 'service', 11: 'intuition', 22: 'vision', 33: 'devotion',
}
const animalThemes = {
  Rat: 'communication', Ox: 'discipline', Tiger: 'leadership', Rabbit: 'sensitivity',
  Dragon: 'sovereignty', Snake: 'transformation', Horse: 'exploration', Goat: 'nurture',
  Monkey: 'play', Rooster: 'analysis', Dog: 'devotion', Pig: 'nurture',
}
const elementThemes = { Wood: 'vision', Fire: 'leadership', Earth: 'nurture', Metal: 'structure', Water: 'intuition' }

// A date-only sky is sampled at noon UTC, but the birth could fall anywhere in that day, in any time zone.
// These are the most degrees a body can travel in that span. The Moon follows the profile chip's rule.
const DAY_DRIFT: Partial<Record<SkyBody, number>> = { sun: 1.1, mercury: 2.4, venus: 1.4, mars: 0.9 }
function holdsAllDay(body: SkyBody, lon: number) {
  if (body === 'moon') return moonSureFromDate(lon)
  const into = norm360(lon) % 30
  const drift = DAY_DRIFT[body] ?? 0.3
  return into >= drift && into <= 30 - drift
}

export function oneskyReading(date: string, source: BirthSky | null, about = false) {
  const numbers = birthNumbers(date)
  if (!numbers) return null
  const sky = source?.precision === 'date-only'
    ? { ...source, angles: undefined, design: undefined } : source
  const timed = sky?.precision === 'timed'
  // Without a birth time, a sign is named only when it holds for the whole day.
  const unsure = sky && !timed ? SKY_BODIES.filter(body => !holdsAllDay(body, sky.personality[body])) : []
  // The solar year turns when the Sun reaches 315 degrees. On that day a date alone cannot choose the year.
  const turning = !!sky && !timed && Math.abs(norm360(sky.personality.sun) - 315) < DAY_DRIFT.sun!
  const year = sky && !turning ? chineseYear(date, sky.personality.sun) : null
  const yearEither = turning ? [chineseYear(date, 314)!, chineseYear(date, 316)!] : null
  const hd = humanDesignFromSky(sky)
  const sign = (lon: number) => SIGN_NAMES[Math.floor(norm360(lon) / 30)]
  const sun = sky && !unsure.includes('sun') ? sign(sky.personality.sun) : null
  const moon = sky && !unsure.includes('moon') ? sign(sky.personality.moon) : null
  const rising = sky?.angles ? sign(sky.angles.asc) : null
  const angle = (name: string, lon: number) => ({ name, sign: sign(lon), lon: norm360(lon) })
  const axes = sky?.angles ? [
    angle('Rising', sky.angles.asc), angle('Midheaven', sky.angles.mc),
    angle('Descendant', sky.angles.asc + 180), angle('Lower Midheaven', sky.angles.mc + 180),
  ] : []
  const houses = rising ? SIGN_NAMES.map((_, index) => ({
    number: index + 1, sign: SIGN_NAMES[(SIGN_NAMES.indexOf(rising) + index) % 12],
  })) : []
  const themes: { system: string; factor: string; themes: string[] }[] = []
  if (sun) themes.push({ system: 'Astrology', factor: sun + ' Sun', themes: solarThemes[SIGN_NAMES.indexOf(sun)] })
  if (hd) themes.push({ system: 'Human Design', factor: hd.type, themes: typeThemes[hd.type] })
  themes.push({ system: 'Numerology', factor: 'Life Path ' + numbers.lifePath, themes: [numberThemes[numbers.lifePath]] })
  if (year) themes.push({
    system: 'Chinese zodiac', factor: year.element + ' ' + year.animal,
    themes: [...new Set([elementThemes[year.element], animalThemes[year.animal]])],
  })
  const recurring = [...new Set(themes.flatMap(item => item.themes))]
    .map(theme => ({ theme, sources: themes.filter(item => item.themes.includes(theme)).map(item => item.system) }))
    .filter(entry => entry.sources.length > 1)
    .sort((a, b) => b.sources.length - a.sources.length)
  const art = sky ? wheelArt(sky) : null
  // The Moon can move half a sign in a day, so a date-only wheel does not place it.
  const wheel = art && !timed ? {
    ...art, planets: art.planets.filter(p => p.key !== 'moon'), aspects: art.aspects.filter(a => a.a !== 'moon' && a.b !== 'moon'),
  } : art
  return {
    numbers, sun, moon, rising, axes, houses, year, yearEither, unsure, hd, themes, recurring, timed, approximate: timed && about,
    wheel, body: hd ? bodygraphArt(hd) : null,
    animalTheme: year ? animalThemes[year.animal] : null, elementTheme: year ? elementThemes[year.element] : null,
  }
}

export type OneskyReading = NonNullable<ReturnType<typeof oneskyReading>>

