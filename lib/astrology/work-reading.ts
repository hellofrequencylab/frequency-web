// Work-focused astrology readings (Onesky port, ADR-2020). Pure, over a stored BirthSky, with no
// ephemeris import. Owner 2026-12-13: "I want to see work based astrological stuff like north
// node". For one person it reads direction (the North and South Nodes), public role (the
// Midheaven and the 10th house), daily work (the 6th house), how they think (Mercury), how they
// commit (Saturn), how they grow (Jupiter), their drive (Mars, solo only), Human Design and the
// Chinese year. Every part is a keyed, plain-language line that Team and Player Cards show as is.
//
// Houses are WHOLE-SIGN houses from the Ascendant: the sign on the rising degree is the 1st house
// and each following sign is the next house. It is the oldest house system and the steadiest for
// a birth time given to the nearest few minutes. Houses, the Midheaven and their rulers need a
// birth time AND a place; without them those parts are left out rather than guessed.
// Chiron is not read: astronomy-engine has no Chiron ephemeris, and we will not invent one.

import { SIGN_INFO, type ZodiacSign } from './signs'
import { signFromLongitude } from './chart-data'
import { humanDesignFromSky } from './human-design'
import { chineseYear } from './chinese-zodiac'
import { norm360, type BirthSky, type SkyBody } from './sky-data'
import { ANIMAL_TRAIT, HD_AUTHORITY_TRAIT, HD_TYPE_TRAIT, PROFILE_LINE_TRAIT } from './personality'

const SIGNS: ZodiacSign[] = [
  'aries', 'taurus', 'gemini', 'cancer', 'leo', 'virgo',
  'libra', 'scorpio', 'sagittarius', 'capricorn', 'aquarius', 'pisces',
]

/** What a sign is about at work (an activity). */
const SIGN_WORK: Record<ZodiacSign, string> = {
  aries: 'leading, starting things and taking the first risk',
  taurus: 'building steady, tangible value',
  gemini: 'learning, teaching and connecting people',
  cancer: 'caring for people and building belonging',
  leo: 'creating, performing and leading with heart',
  virgo: 'improving systems, craft and service',
  libra: 'partnering, mediating and making things fair',
  scorpio: 'transforming things and handling what is hard',
  sagittarius: 'exploring, teaching and sharing the big picture',
  capricorn: 'building structures and earning real authority',
  aquarius: 'innovating and working for the whole community',
  pisces: 'healing, art and imagination',
}

/** How a sign likes to work (a manner). */
const SIGN_STYLE: Record<ZodiacSign, string> = {
  aries: 'fast starts and clear challenges',
  taurus: 'a steady pace and room to do it properly',
  gemini: 'variety, quick conversations and many threads',
  cancer: 'a caring team and a sense of home base',
  leo: 'room to shine and creative ownership',
  virgo: 'clear tasks, good tools and time to get details right',
  libra: 'a good partner and a pleasant space',
  scorpio: 'focus, privacy and deep work',
  sagittarius: 'freedom, meaning and room to roam',
  capricorn: 'goals, structure and visible progress',
  aquarius: 'independence and a mission bigger than the job',
  pisces: 'flow, quiet and work that means something',
}

const MERCURY_STYLE: Record<ZodiacSign, string> = {
  aries: 'thinks fast and says it straight',
  taurus: 'thinks it through slowly and speaks with weight',
  gemini: 'thinks out loud and loves a back-and-forth',
  cancer: 'remembers everything and speaks with care',
  leo: 'tells a story and speaks with conviction',
  virgo: 'analyses carefully and catches the details',
  libra: 'weighs both sides and phrases things kindly',
  scorpio: 'reads between the lines and asks the real question',
  sagittarius: 'sees the big picture and speaks bluntly',
  capricorn: 'plans in steps and says only what is useful',
  aquarius: 'thinks in systems and new ideas',
  pisces: 'thinks in images and feelings',
}

const MARS_STYLE: Record<ZodiacSign, string> = {
  aries: 'bursts of fast, competitive energy',
  taurus: 'slow-building, unstoppable persistence',
  gemini: 'restless energy across many projects',
  cancer: 'fierce effort on behalf of people they care about',
  leo: 'proud, wholehearted effort',
  virgo: 'careful, efficient effort',
  libra: 'effort that rises with a partner',
  scorpio: 'intense, all-in focus',
  sagittarius: 'enthusiastic sprints toward a big goal',
  capricorn: 'disciplined, long-haul effort',
  aquarius: 'effort for a cause',
  pisces: 'effort that follows inspiration',
}

/** What each whole-sign house covers, at work. */
const HOUSE_AREA = [
  '', 'self and first impressions', 'money and resources', 'communication and local networks',
  'home base and roots', 'creativity and play', 'daily work and health', 'partnerships and clients',
  'shared resources and deep change', 'teaching, travel and big ideas', 'career and public role',
  'community, networks and teams', 'behind-the-scenes and inner work',
]

const RULER: Record<ZodiacSign, SkyBody> = {
  aries: 'mars', taurus: 'venus', gemini: 'mercury', cancer: 'moon', leo: 'sun', virgo: 'mercury',
  libra: 'venus', scorpio: 'pluto', sagittarius: 'jupiter', capricorn: 'saturn', aquarius: 'uranus', pisces: 'neptune',
}
const BODY_LABEL: Record<SkyBody, string> = {
  sun: 'the Sun', moon: 'the Moon', mercury: 'Mercury', venus: 'Venus', mars: 'Mars', jupiter: 'Jupiter',
  saturn: 'Saturn', uranus: 'Uranus', neptune: 'Neptune', pluto: 'Pluto', northNode: 'the North Node',
}

const ordinal = (n: number) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`
const signIndex = (lon: number) => Math.floor(norm360(lon) / 30)

type WorkPartKey =
  | 'northNode' | 'southNode' | 'midheaven' | 'house10' | 'house6'
  | 'sun' | 'moon' | 'mercury' | 'saturn' | 'jupiter' | 'drive'
  | 'hdType' | 'hdAuthority' | 'hdProfile' | 'chinese'

interface WorkPart {
  key: WorkPartKey
  label: string
  /** The placement, e.g. "Capricorn, 10th house". */
  value: string
  /** One plain-language line. */
  text: string
}

interface WorkReading {
  /** True when a birth time and place gave houses and the Midheaven. */
  hasHouses: boolean
  parts: WorkPart[]
}

/** Whole-sign house (1-12) of a longitude, given the Ascendant. */
export function wholeSignHouse(lon: number, asc: number): number {
  return ((signIndex(lon) - signIndex(asc) + 12) % 12) + 1
}

/** One person's work reading. Null without a sky or a birth date. */
export function workReading(sky: BirthSky | null, birthDate: string | null): WorkReading | null {
  if (!sky || !birthDate) return null
  const asc = sky.angles?.asc
  const house = (lon: number) => (asc === undefined ? null : wholeSignHouse(lon, asc))
  const where = (lon: number) => {
    const h = house(lon)
    return `${SIGN_INFO[signFromLongitude(lon)].label}${h ? `, ${ordinal(h)} house` : ''}`
  }
  const parts: WorkPart[] = []

  const nn = sky.personality.northNode
  const sn = norm360(nn + 180)
  const nnSign = signFromLongitude(nn)
  const snSign = signFromLongitude(sn)
  const nnHouse = house(nn)
  parts.push({
    key: 'northNode', label: 'North Node', value: where(nn),
    text: `growth path: ${SIGN_WORK[nnSign]}${nnHouse ? `, especially in ${HOUSE_AREA[nnHouse]}` : ''}`,
  })
  parts.push({
    key: 'southNode', label: 'South Node', value: where(sn),
    text: `already strong at ${SIGN_WORK[snSign]}; a comfort zone to build from, not stay in`,
  })

  if (asc !== undefined && sky.angles) {
    const mcSign = signFromLongitude(sky.angles.mc)
    parts.push({ key: 'midheaven', label: 'Midheaven', value: SIGN_INFO[mcSign].label, text: `public role: known for ${SIGN_WORK[mcSign]}` })
    for (const [key, n] of [['house10', 10], ['house6', 6]] as const) {
      const sign = SIGNS[(signIndex(asc) + n - 1) % 12]
      const ruler = RULER[sign]
      const rulerHouse = wholeSignHouse(sky.personality[ruler], asc)
      parts.push({
        key, label: `${ordinal(n)} house`, value: `${SIGN_INFO[sign].label}, ruled by ${BODY_LABEL[ruler]} in the ${ordinal(rulerHouse)}`,
        text: n === 10
          ? `career thrives on ${SIGN_WORK[sign]}, and is tied to ${HOUSE_AREA[rulerHouse]}`
          : `daily work goes best with ${SIGN_STYLE[sign]}, and is tied to ${HOUSE_AREA[rulerHouse]}`,
      })
    }
  }

  const sun = signFromLongitude(sky.personality.sun)
  parts.push({ key: 'sun', label: 'Sun', value: where(sky.personality.sun), text: `core purpose: ${SIGN_WORK[sun]}` })
  if (sky.precision === 'timed') {
    const moon = signFromLongitude(sky.personality.moon)
    parts.push({ key: 'moon', label: 'Moon', value: where(sky.personality.moon), text: `works best emotionally with ${SIGN_STYLE[moon]}` })
  }
  const merc = signFromLongitude(sky.personality.mercury)
  parts.push({ key: 'mercury', label: 'Mercury', value: where(sky.personality.mercury), text: MERCURY_STYLE[merc] })
  const sat = signFromLongitude(sky.personality.saturn)
  parts.push({ key: 'saturn', label: 'Saturn', value: where(sky.personality.saturn), text: `earns mastery slowly through ${SIGN_WORK[sat]}` })
  const jup = signFromLongitude(sky.personality.jupiter)
  parts.push({ key: 'jupiter', label: 'Jupiter', value: where(sky.personality.jupiter), text: `grows and finds luck through ${SIGN_WORK[jup]}` })
  const mars = signFromLongitude(sky.personality.mars)
  parts.push({ key: 'drive', label: 'Drive (Mars)', value: where(sky.personality.mars), text: MARS_STYLE[mars] })

  const hd = humanDesignFromSky(sky)
  if (hd) {
    const [p1, p2] = hd.profile.split('/')
    parts.push({ key: 'hdType', label: 'Human Design', value: hd.type, text: HD_TYPE_TRAIT[hd.type] })
    parts.push({ key: 'hdAuthority', label: 'Authority', value: hd.authority, text: HD_AUTHORITY_TRAIT[hd.authority] ?? '' })
    parts.push({ key: 'hdProfile', label: 'Profile', value: hd.profile, text: `the ${PROFILE_LINE_TRAIT[p1]} and the ${PROFILE_LINE_TRAIT[p2]}` })
  }
  const cy = chineseYear(birthDate, sky.personality.sun)
  if (cy) parts.push({ key: 'chinese', label: 'Chinese year', value: `${cy.element} ${cy.animal}`, text: ANIMAL_TRAIT[cy.animal] })

  return { hasHouses: asc !== undefined, parts }
}
