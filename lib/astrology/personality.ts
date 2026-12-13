// Personality readings and pairwise personality matching (Onesky port, ADR-2020). Pure, over a
// stored BirthSky, no ephemeris import. Owner 2026-12-13: "I want astrological personality
// matching", so this reads WHO someone is (their Big Three, element balance, Human Design and
// Chinese year) in plain words that Team and Player Cards can show as they are, and how two
// people's personalities meet. Never romance: no Venus or Mars reading, no attraction language.
// Copy follows docs/CONTENT-VOICE.md: plain, warm, no em dashes, never a verdict.

import { SIGN_INFO, type ZodiacSign, type Element } from './signs'
import { signFromLongitude } from './chart-data'
import { humanDesignFromSky, type HumanDesignChart } from './human-design'
import { chineseYear, type ChineseYear } from './chinese-zodiac'
import { workTogether, type WorkPerson } from './work-together'
import type { BirthSky } from './sky-data'

const SUN_TRAIT: Record<ZodiacSign, string> = {
  aries: 'a self-starter who goes first and learns by doing',
  taurus: 'steady and patient, builds things that last',
  gemini: 'curious and quick, connects people and ideas',
  cancer: 'protective and caring, makes a group feel like home',
  leo: 'warm and generous, brings heart and a bit of spotlight',
  virgo: 'precise and helpful, makes things work better',
  libra: 'fair-minded and diplomatic, keeps the peace',
  scorpio: 'intense and loyal, goes deep and sees through things',
  sagittarius: 'big-picture and honest, always after the next horizon',
  capricorn: 'ambitious and dependable, plays the long game',
  aquarius: 'original and independent, thinks about the whole group',
  pisces: 'intuitive and kind, feels what others feel',
}

const MOON_TRAIT: Record<ZodiacSign, string> = {
  aries: 'recharges through action and a fresh start',
  taurus: 'feels safe with comfort, routine and good food',
  gemini: 'settles by talking things through',
  cancer: 'needs close people and a place to belong',
  leo: 'needs to feel seen and appreciated',
  virgo: 'calms down by sorting and fixing things',
  libra: 'needs harmony and good company',
  scorpio: 'needs trust and real depth',
  sagittarius: 'needs room to roam and something to look forward to',
  capricorn: 'feels secure with a plan and progress',
  aquarius: 'needs space and the freedom to be different',
  pisces: 'needs quiet, music or time near water to reset',
}

const RISING_TRAIT: Record<ZodiacSign, string> = {
  aries: 'comes across direct and energetic',
  taurus: 'comes across calm and grounded',
  gemini: 'comes across chatty and bright',
  cancer: 'comes across gentle and caring',
  leo: 'comes across confident and warm',
  virgo: 'comes across thoughtful and put-together',
  libra: 'comes across friendly and gracious',
  scorpio: 'comes across magnetic and private',
  sagittarius: 'comes across open and upbeat',
  capricorn: 'comes across serious and capable',
  aquarius: 'comes across unusual and friendly',
  pisces: 'comes across soft and dreamy',
}

const ELEMENT_TRAIT: Record<Element, string> = {
  fire: 'drive and enthusiasm',
  earth: 'practical follow-through',
  air: 'ideas and conversation',
  water: 'feeling and intuition',
}

export const HD_TYPE_TRAIT: Record<HumanDesignChart['type'], string> = {
  Generator: 'steady life-force energy; does best saying yes to what genuinely lights them up',
  'Manifesting Generator': 'fast, multi-passionate energy; does best responding, then telling people the plan',
  Manifestor: 'an initiator who gets things moving; does best telling people before acting',
  Projector: 'a natural guide who sees people and systems clearly; does best when invited',
  Reflector: 'a mirror for the group\'s health; does best taking time before big decisions',
}

export const HD_AUTHORITY_TRAIT: Record<string, string> = {
  Emotional: 'decides best after the feelings settle, so sleep on it',
  Sacral: 'decides best from a gut yes or no in the moment',
  Splenic: 'decides best from a quiet first instinct',
  'Ego Manifested': 'decides best from what they truly want and will commit to',
  'Ego Projected': 'decides best by hearing themselves say what they want',
  'Self-Projected': 'decides best by talking it out and hearing what feels true',
  'Mental (outer authority)': 'decides best by talking it over with trusted people',
  Lunar: 'decides best over a full month',
}

export const PROFILE_LINE_TRAIT: Record<string, string> = {
  '1': 'researcher', '2': 'natural talent', '3': 'experimenter',
  '4': 'connector', '5': 'problem-solver', '6': 'role model',
}

export const ANIMAL_TRAIT: Record<string, string> = {
  Rat: 'resourceful and quick-witted', Ox: 'diligent and dependable', Tiger: 'brave and bold',
  Rabbit: 'gentle and tactful', Dragon: 'confident and ambitious', Snake: 'wise and perceptive',
  Horse: 'energetic and free-spirited', Goat: 'creative and kind', Monkey: 'clever and playful',
  Rooster: 'observant and hardworking', Dog: 'loyal and honest', Pig: 'generous and easygoing',
}

interface PersonalityLine {
  system: 'western' | 'human-design' | 'chinese'
  label: string
  value: string
  text: string
}

interface PersonalityReading {
  /** e.g. "Leo Sun, Pisces Moon, Virgo Rising". Rising only with a timed sky and a place. */
  bigThree: string
  /** The strongest element across the personal planets, and what it gives. */
  element: { element: Element; text: string }
  humanDesign: { type: string; profile: string; authority: string } | null
  chinese: { animal: string; element: string } | null
  /** Plain-language lines, ready to show, in display order. */
  lines: PersonalityLine[]
}

const PERSONAL: (keyof BirthSky['personality'])[] = ['sun', 'moon', 'mercury', 'venus', 'mars']

/** One person's personality reading. Null without a sky or a birth date. */
export function personalityReading(sky: BirthSky | null, birthDate: string | null): PersonalityReading | null {
  if (!sky || !birthDate) return null
  const sun = signFromLongitude(sky.personality.sun)
  const moon = signFromLongitude(sky.personality.moon)
  const rising = sky.angles ? signFromLongitude(sky.angles.asc) : null
  const lines: PersonalityLine[] = []

  lines.push({ system: 'western', label: 'Sun', value: SIGN_INFO[sun].label, text: SUN_TRAIT[sun] })
  // A date-only Moon can be off by a sign, so it only reads from a timed sky.
  if (sky.precision === 'timed') lines.push({ system: 'western', label: 'Moon', value: SIGN_INFO[moon].label, text: MOON_TRAIT[moon] })
  if (rising) lines.push({ system: 'western', label: 'Rising', value: SIGN_INFO[rising].label, text: RISING_TRAIT[rising] })

  const counts: Record<Element, number> = { fire: 0, earth: 0, air: 0, water: 0 }
  for (const b of PERSONAL) counts[SIGN_INFO[signFromLongitude(sky.personality[b])].element] += b === 'sun' ? 2 : 1
  if (rising) counts[SIGN_INFO[rising].element] += 1
  const top = (Object.keys(counts) as Element[]).sort((x, y) => counts[y] - counts[x] || x.localeCompare(y))[0]
  const element = { element: top, text: `leads with ${ELEMENT_TRAIT[top]}` }
  lines.push({ system: 'western', label: 'Element', value: top[0].toUpperCase() + top.slice(1), text: element.text })

  const hd = humanDesignFromSky(sky)
  if (hd) {
    const [p1, p2] = hd.profile.split('/')
    lines.push({ system: 'human-design', label: 'Human Design', value: hd.type, text: HD_TYPE_TRAIT[hd.type] })
    lines.push({ system: 'human-design', label: 'Authority', value: hd.authority, text: HD_AUTHORITY_TRAIT[hd.authority] ?? '' })
    lines.push({
      system: 'human-design', label: 'Profile', value: hd.profile,
      text: `${PROFILE_LINE_TRAIT[p1]} and ${PROFILE_LINE_TRAIT[p2]}`,
    })
  }

  const cy: ChineseYear | null = chineseYear(birthDate, sky.personality.sun)
  if (cy) lines.push({ system: 'chinese', label: 'Chinese year', value: `${cy.element} ${cy.animal}`, text: ANIMAL_TRAIT[cy.animal] })

  return {
    bigThree: [`${SIGN_INFO[sun].label} Sun`, sky.precision === 'timed' ? `${SIGN_INFO[moon].label} Moon` : null, rising ? `${SIGN_INFO[rising].label} Rising` : null]
      .filter(Boolean).join(', '),
    element,
    humanDesign: hd ? { type: hd.type, profile: hd.profile, authority: hd.authority } : null,
    chinese: cy ? { animal: cy.animal, element: cy.element } : null,
    lines,
  }
}

type PersonalityMatchBand = 'natural fit' | 'good balance' | 'growth pair'

interface PersonalityMatch {
  /** In [0,1], for sorting only. Averaged over the systems both people have. */
  score: number
  band: PersonalityMatchBand
  /** One line to show on a card. */
  headline: string
  /** What clicks between them, strongest first. */
  strengths: string[]
  /** What to watch, strongest first. */
  watch: string[]
  systems: ('western' | 'human-design' | 'chinese')[]
}

/** Pairwise personality matching across astrology, Human Design and the Chinese year. Symmetric
 *  in score and band. Null when either person has no sky. */
export function personalityMatch(a: WorkPerson | null, b: WorkPerson | null): PersonalityMatch | null {
  const w = workTogether(a, b)
  if (!w) return null
  const band: PersonalityMatchBand = w.score >= 0.68 ? 'natural fit' : w.score >= 0.52 ? 'good balance' : 'growth pair'
  const strengths = w.notes.filter((n) => n.kind === 'strength').map((n) => n.text)
  const watch = w.notes.filter((n) => n.kind === 'friction').map((n) => n.text)
  return {
    score: w.score,
    band,
    headline: strengths[0] ?? watch[0] ?? 'different styles that can learn from each other',
    strengths: strengths.slice(0, 4),
    watch: watch.slice(0, 3),
    systems: w.systems,
  }
}
