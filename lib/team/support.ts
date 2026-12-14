// HOW TO SUPPORT A TEAMMATE (owner 2026-12-14: "More suggestion on how to support a team member"; Team is a team
// and HR dashboard "that values Astrology and Human Design just as much as any business tool").
// Turns a stored birth sky into six short, practical guides: how to ask them, how they take feedback, how to
// thank them, energy and rest, where they are growing, and what to watch for. Human Design leads where there
// is a birth time; the signs fill in the rest. Plus the plain facts a teammate page shows (birthday, local time).
// Pure: no React, no Supabase, no clock (callers pass `now`).

import { signFromLongitude } from '@/lib/astrology/chart-data'
import { humanDesignFromSky, type CenterId, type HumanDesignChart } from '@/lib/astrology/human-design'
import { SIGN_INFO, type ZodiacSign } from '@/lib/astrology/signs'
import type { BirthSky } from '@/lib/astrology/sky-data'

type Element = 'fire' | 'earth' | 'air' | 'water'
type SupportKey = 'ask' | 'feedback' | 'thanks' | 'energy' | 'growth' | 'watch'
type SupportSection = { key: SupportKey; title: string; lines: string[]; from: string[] }

const ASK_BY_TYPE: Record<HumanDesignChart['type'], string> = {
  Generator: 'Ask yes or no questions and listen to the first answer. Their gut knows before their head does.',
  'Manifesting Generator': 'Ask yes or no questions, then let them move fast and skip steps. They correct course as they go.',
  Projector: 'Invite them in and ask for their read. They give their best guidance when it is asked for.',
  Manifestor: 'Ask them to tell you what they are starting, then get out of the way. Long permission rounds drain them.',
  Reflector: 'Give big asks time, ideally a few weeks, and ask how the room and the people feel to them.',
}
const ASK_BY_AUTHORITY: Record<string, string> = {
  Emotional: 'Never ask for a big answer on the spot. Give it a night, or two.',
  Sacral: 'A quick "does this light you up?" tells you more than a long pitch.',
  Splenic: 'Their first instinct is the answer. Ask in the moment, not after a week.',
  'Ego Manifested': 'Ask what they actually want to commit to. A promise they want is a promise they keep.',
  'Ego Projected': 'Ask what they want out of it. Their will follows what they truly want.',
  'Self-Projected': 'Let them talk it through out loud. They hear their answer as they say it.',
  'Mental (outer authority)': 'Let them talk it through with a few trusted people before they decide.',
  Lunar: 'Give big decisions about a month.',
}
const FEEDBACK_BY_ELEMENT: Record<Element, string> = {
  fire: 'Say it straight and quick, then move on. They respect directness and hate a slow build-up.',
  earth: 'Be concrete: one example, one fix, ideally in writing they can come back to.',
  air: 'Make it a conversation. Give the reason behind it and let them push back.',
  water: 'Do it in private and lead with care. Check in a day later.',
}
const THANKS_BY_ELEMENT: Record<Element, string> = {
  fire: 'Name the win out loud, in front of the team.',
  earth: 'Make it tangible: time back, a better tool, or a real reward.',
  air: 'Tell them what their idea made possible, and share it with others.',
  water: 'A personal note or a quiet word means more than a shout-out.',
}
const ENERGY_BY_TYPE: Record<HumanDesignChart['type'], string> = {
  Generator: 'Steady energy for work they love. Point them at that, and let them stop when they are spent.',
  'Manifesting Generator': 'High, fast energy across many threads. Let them juggle, and plan a real off switch.',
  Projector: 'Best in focused bursts, not long grinds. Protect their rest and keep their hours short.',
  Manifestor: 'Big pushes, then real time alone to recover. Do not schedule them back to back.',
  Reflector: 'Their energy mirrors the people and places around them. A good room matters most.',
}
const REST_BY_ELEMENT: Record<Element, string> = {
  fire: 'They recharge by moving: a walk, a game, something new.',
  earth: 'They recharge with routine, good food and time outside.',
  air: 'They recharge through good conversation and a change of scene.',
  water: 'They recharge with quiet and people who feel safe.',
}
const NOT_SELF: Record<HumanDesignChart['type'], string> = {
  Generator: 'Frustration is their signal that the work is wrong for them, not that they need to push harder.',
  'Manifesting Generator': 'Frustration and flashes of anger mean they are stuck waiting or doing work that is not theirs.',
  Projector: 'Bitterness means they have been unseen or overworked. Ask for their view and lighten the load.',
  Manifestor: 'Anger means they feel blocked or were not told. Keep them informed and unblock early.',
  Reflector: 'Disappointment means the environment is off. Change the room before changing them.',
}
/** What a sign's Saturn is slow and careful about, said as a watch-for. */
const SATURN_WATCH: Record<Element, string> = {
  fire: 'They can hold back from leading until they feel ready. Give them small chances to go first.',
  earth: 'They can over-work to feel secure. Make it clear the job is safe.',
  air: 'They can doubt their own ideas. Ask for them directly.',
  water: 'They can guard their feelings at work. Make it safe to say what is hard.',
}
const GROWTH_BY_SIGN: Record<ZodiacSign, string> = {
  aries: 'Leading on their own and taking the first step.',
  taurus: 'Slowing down and building something that lasts.',
  gemini: 'Asking questions, learning and sharing what they know.',
  cancer: 'Caring for the team and making it feel like home.',
  leo: 'Stepping into the spotlight and creating from the heart.',
  virgo: 'Getting the details right and being of real service.',
  libra: 'Partnering, and letting others share the load.',
  scorpio: 'Going deep, sharing power and handling hard things.',
  sagittarius: 'Teaching, exploring and trusting the bigger picture.',
  capricorn: 'Taking responsibility and building real authority.',
  aquarius: 'Working for the whole group and trying new ways.',
  pisces: 'Trusting intuition and making room for imagination.',
}
const OPEN_WATCH: Partial<Record<CenterId, string>> = {
  Root: 'Deadline pressure hits them hard. Clear, calm timelines help.',
  Sacral: 'They can over-commit and burn out. Watch their hours.',
  Heart: 'They may try to prove themselves. Make it clear they have nothing to prove.',
  SolarPlexus: 'They soak up the room\'s mood. Keep hard talks calm.',
}

const signOf = (lon: number): ZodiacSign => signFromLongitude(lon)
const elementOf = (sign: ZodiacSign): Element => SIGN_INFO[sign].element as Element
const label = (sign: ZodiacSign) => SIGN_INFO[sign].label

/** Seven or more open centers: most of the chart takes in other people's energy. */
const OPEN_HEAVY = 7
const OPEN_HEAVY_LINE =
  'Most of their chart is open, so they take in and amplify the people around them. Give them quiet time alone after busy days to sort out what is theirs and what they picked up.'

/** Six practical guides from a birth sky. Null without one. */
export function supportGuide(sky: BirthSky | null): SupportSection[] | null {
  if (!sky) return null
  const timed = sky.precision === 'timed'
  const hd = timed ? humanDesignFromSky(sky) : null
  const sun = signOf(sky.personality.sun)
  const moon = signOf(sky.personality.moon)
  const mercury = signOf(sky.personality.mercury)
  const saturn = signOf(sky.personality.saturn)
  const node = signOf(sky.personality.northNode)
  // A date-only Moon can be off by a sign, so the Sun stands in for it.
  const heart = timed ? moon : sun
  const heartFrom = timed ? `Moon in ${label(moon)}` : `Sun in ${label(sun)}`

  const out: SupportSection[] = []
  const ask: string[] = []
  const askFrom: string[] = []
  if (hd) {
    ask.push(ASK_BY_TYPE[hd.type])
    askFrom.push(hd.type)
    const a = ASK_BY_AUTHORITY[hd.authority]
    if (a) {
      ask.push(a)
      askFrom.push(`${hd.authority} authority`.replace(' (outer authority) authority', ' authority'))
    }
  } else {
    ask.push(FEEDBACK_BY_ELEMENT[elementOf(mercury)].split('. ')[0] + '.')
    askFrom.push(`Mercury in ${label(mercury)}`)
  }
  out.push({ key: 'ask', title: 'How to ask them', lines: ask, from: askFrom })
  out.push({ key: 'feedback', title: 'How they take feedback', lines: [FEEDBACK_BY_ELEMENT[elementOf(mercury)]], from: [`Mercury in ${label(mercury)}`] })
  out.push({ key: 'thanks', title: 'How to thank them', lines: [THANKS_BY_ELEMENT[elementOf(heart)]], from: [heartFrom] })
  // A mostly open chart (one or two channels, the rest single "hanging" gates) soaks up the room. Owner 2026-12-14
  // asked why a teammate showed only Sacral and Throat; this says what that means for supporting them.
  const openHeavy = hd && hd.openCenters.length >= OPEN_HEAVY ? [OPEN_HEAVY_LINE] : []
  out.push({
    key: 'energy',
    title: 'Energy and rest',
    lines: [...(hd ? [ENERGY_BY_TYPE[hd.type]] : []), ...openHeavy, REST_BY_ELEMENT[elementOf(heart)]],
    from: [...(hd ? [hd.type] : []), ...(openHeavy.length && hd ? [`${hd.openCenters.length} of 9 centers open`] : []), heartFrom],
  })
  out.push({ key: 'growth', title: 'Where they are growing', lines: [GROWTH_BY_SIGN[node], 'Hand them chances at it.'], from: [`North Node in ${label(node)}`] })
  const watch: string[] = []
  const watchFrom: string[] = []
  if (hd) {
    watch.push(NOT_SELF[hd.type])
    watchFrom.push(hd.type)
    const open = (['Root', 'Sacral', 'Heart', 'SolarPlexus'] as CenterId[]).find((c) => hd.openCenters.includes(c) && OPEN_WATCH[c])
    if (open) {
      watch.push(OPEN_WATCH[open]!)
      watchFrom.push(`Open ${open === 'SolarPlexus' ? 'Emotions' : open === 'Heart' ? 'Will' : open}`)
    }
  }
  watch.push(SATURN_WATCH[elementOf(saturn)])
  watchFrom.push(`Saturn in ${label(saturn)}`)
  out.push({ key: 'watch', title: 'Watch for', lines: watch, from: watchFrom })
  return out
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** "April 10", plus the year when the viewer may see it. Birth time and place are never shown. */
export function birthdayLine(date: string | null, withYear: boolean): string | null {
  const m = date?.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return null
  const month = MONTHS[Number(m[2]) - 1]
  if (!month) return null
  return `${month} ${Number(m[3])}${withYear ? `, ${m[1]}` : ''}`
}

/** Days until their next birthday (0 = today), on the calendar of `today` (YYYY-MM-DD). */
export function daysToBirthday(date: string | null, today: string): number | null {
  const b = date?.match(/^\d{4}-(\d{2})-(\d{2})$/)
  const t = today.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!b || !t) return null
  const y = Number(t[1])
  const now = Date.UTC(y, Number(t[2]) - 1, Number(t[3]))
  let next = Date.UTC(y, Number(b[1]) - 1, Number(b[2]))
  if (next < now) next = Date.UTC(y + 1, Number(b[1]) - 1, Number(b[2]))
  return Math.round((next - now) / 86_400_000)
}

/** Their local time, e.g. "9:14 AM", or null for a missing or unknown time zone. */
export function localTime(timeZone: string | null, now: Date): string | null {
  if (!timeZone) return null
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit' }).format(now)
  } catch {
    return null
  }
}
