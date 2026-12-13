// THE TEAM PROFILE, the pure half (owner 2026-12-13: "the simplest astrological and basic questionnaire card
// thing system ever"; concept https://claude.ai/artifact/8KmkUx5DRe9ovwzA67ZDCq). Each person on the Team has
// one profile. Their chart writes most of it (astrology, Human Design and the Chinese year, from
// lib/astrology); they add six short answers here. The whole Team reads every profile.
//
// Nothing here ever decides a seat, a hire, pay or removal, and nothing here holds birth data.
// Pure: no React, no Supabase, no clock.

import type { ChartBody, NatalChart } from '@/lib/astrology/chart-data'
import { chineseYear } from '@/lib/astrology/chinese-zodiac'
import { SIGN_INFO } from '@/lib/astrology/signs'
import type { BirthSky } from '@/lib/astrology/sky-data'
import { workReading } from '@/lib/astrology/work-reading'
import { personalityReading } from '@/lib/astrology/personality'

const MAX_LINE = 200

/** The five stages work moves through. A person picks the ones that light them up and the one that drains them. */
export const WORK_STAGES = [
  { key: 'spark', label: 'Spark', blurb: 'New ideas' },
  { key: 'shape', label: 'Shape', blurb: 'Choosing the plan' },
  { key: 'rally', label: 'Rally', blurb: 'Getting people moving' },
  { key: 'build', label: 'Build', blurb: 'Doing the work' },
  { key: 'finish', label: 'Finish', blurb: 'Over the line' },
] as const
type WorkStage = (typeof WORK_STAGES)[number]['key']

export const ASK_STYLES = [
  { key: 'direct', label: 'Just ask me', hint: 'likes a plain, direct ask' },
  { key: 'yesno', label: 'A yes or no question', hint: 'likes a yes or no question' },
  { key: 'invite', label: 'Invite me, don’t assign', hint: 'likes to be invited, not assigned' },
  { key: 'headsup', label: 'A heads-up first', hint: 'likes a heads-up before an ask' },
] as const
type AskStyle = (typeof ASK_STYLES)[number]['key']

export const BEST_HOURS = [
  { key: 'morning', label: 'Mornings' },
  { key: 'midday', label: 'Midday' },
  { key: 'afternoon', label: 'Afternoons' },
  { key: 'evening', label: 'Evenings' },
] as const
type BestHour = (typeof BEST_HOURS)[number]['key']

/** Why people give their time, in plain words. Pick up to two. */
export const MOTIVES = [
  { key: 'values', label: 'It matters to me' },
  { key: 'learning', label: 'Learning something new' },
  { key: 'growth', label: 'Growing as a person' },
  { key: 'career', label: 'My work or career' },
  { key: 'people', label: 'Being with people' },
  { key: 'steady', label: 'It keeps me steady' },
] as const
type Motive = (typeof MOTIVES)[number]['key']
export const MAX_MOTIVES = 2

export interface TeamProfileAnswers {
  /** 1. Stages that light me up (any number) and the one that drains me. */
  lights: WorkStage[]
  drains: WorkStage | null
  /** 2. How to ask me. */
  ask: AskStyle | null
  /** 3. When I'm at my best. */
  hours: BestHour[]
  /** 4. Hours a week I can give; null = not said. */
  weeklyHours: number | null
  /** 5. Why I'm here, up to two. */
  motives: Motive[]
  /** 6. One thing never to do. */
  never: string
}

/** The six questions, in order, for progress and the help article. */
export const QUESTION_COUNT = 6

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const text = (v: unknown): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, MAX_LINE) : '')
function oneOf<T extends string>(keys: readonly { key: T }[], v: unknown): T | null {
  return keys.some((k) => k.key === v) ? (v as T) : null
}
function manyOf<T extends string>(keys: readonly { key: T }[], v: unknown, max = keys.length): T[] {
  const list = Array.isArray(v) ? v : typeof v === 'string' ? [v] : []
  const out: T[] = []
  for (const k of keys) if (list.includes(k.key) && out.length < max) out.push(k.key)
  return out
}

/** Any stored or submitted value into clean answers. Unknown keys and bad values are dropped. PURE. */
export function sanitizeAnswers(raw: unknown): TeamProfileAnswers {
  const r = isObj(raw) ? raw : {}
  const drains = oneOf(WORK_STAGES, r.drains)
  const hoursRaw = typeof r.weeklyHours === 'string' && r.weeklyHours.trim() !== '' ? Number(r.weeklyHours) : r.weeklyHours
  return {
    // A stage cannot both light you up and drain you: the drain wins, since it was picked on purpose.
    lights: manyOf(WORK_STAGES, r.lights).filter((s) => s !== drains),
    drains,
    ask: oneOf(ASK_STYLES, r.ask),
    hours: manyOf(BEST_HOURS, r.hours),
    weeklyHours: typeof hoursRaw === 'number' && Number.isFinite(hoursRaw) && hoursRaw >= 0 && hoursRaw <= 80 ? Math.round(hoursRaw) : null,
    motives: manyOf(MOTIVES, r.motives, MAX_MOTIVES),
    never: text(r.never),
  }
}

/** How many of the six questions are answered. PURE. */
export function answeredCount(a: TeamProfileAnswers): number {
  return [a.lights.length > 0 || a.drains != null, a.ask, a.hours.length > 0, a.weeklyHours != null, a.motives.length > 0, a.never].filter(Boolean)
    .length
}

const labelOf = <T extends string>(list: readonly { key: T; label: string }[], k: T) => list.find((x) => x.key === k)?.label ?? k
const joinAnd = (xs: string[]) => (xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`)

/** Label lists for the profile face. PURE. */
export function stageLabels(keys: readonly WorkStage[]): string[] {
  return keys.map((k) => labelOf(WORK_STAGES, k))
}
export function motiveLabels(keys: readonly Motive[]): string[] {
  return keys.map((k) => labelOf(MOTIVES, k))
}

/**
 * The one line a teammate reads before they ask: "Ana likes a yes or no question. Best in the mornings,
 * about 6 hours a week." Null when the answers say nothing about asking, hours or time. PURE.
 */
export function askHint(name: string, a: TeamProfileAnswers): string | null {
  const first = name.trim().split(/\s+/)[0] || 'They'
  const parts: string[] = []
  const ask = ASK_STYLES.find((s) => s.key === a.ask)?.hint
  if (ask) parts.push(`${first} ${ask}.`)
  const when = a.hours.length ? `Best in the ${joinAnd(a.hours.map((h) => labelOf(BEST_HOURS, h).toLowerCase()))}` : ''
  const time = a.weeklyHours != null ? `about ${a.weeklyHours} hour${a.weeklyHours === 1 ? '' : 's'} a week` : ''
  if (when && time) parts.push(`${when}, ${time}.`)
  else if (when) parts.push(`${when}.`)
  else if (time) parts.push(`${parts.length ? 'Has' : first + ' has'} ${time}.`)
  return parts.length ? parts.join(' ') : null
}

/** Where a chart line sits on the profile: where they are headed, how they work, and their design. */
type ChartGroup = 'direction' | 'work' | 'design'
type ChartReadingLine = { group: ChartGroup; label: string; value: string; note: string }
type ChartReading = { badges: string[]; lines: ChartReadingLine[]; hasHouses: boolean }

const PART_GROUP: Record<string, ChartGroup> = {
  northNode: 'direction', southNode: 'direction', midheaven: 'direction', house10: 'direction', house6: 'direction',
  sun: 'work', moon: 'work', mercury: 'work', saturn: 'work', jupiter: 'work', drive: 'work',
  hdType: 'design', hdAuthority: 'design', hdProfile: 'design', chinese: 'design',
}

/**
 * The chart half from the full birth sky (LIVE-3701/3702): the Nodes, Midheaven and 6th and 10th houses
 * (with a birth time and city), the work planets, Human Design and the Chinese year, each as one plain line.
 * Badges lead with Human Design, then the Sun, then the Chinese year. Null without a sky. PURE.
 */
export function skyChartReading(sky: BirthSky | null, birthDate: string | null): ChartReading | null {
  const work = workReading(sky, birthDate)
  const me = personalityReading(sky, birthDate)
  if (!work || !me) return null
  const lines = work.parts.map((p) => ({ group: PART_GROUP[p.key] ?? 'work', label: p.label, value: p.value, note: p.text }))
  const badges = [
    ...(me.humanDesign ? [`${me.humanDesign.type} ${me.humanDesign.profile}`] : []),
    ...me.bigThree.split(', '),
    ...(me.chinese ? [`${me.chinese.element} ${me.chinese.animal}`] : []),
  ]
  return { badges, lines, hasHouses: work.hasHouses }
}

// ── The chart half, from the stored date-only chart (ADR-1138) ──────────────────────────────────────
// A birth date alone gives the planets' signs and the Chinese year. Human Design, the Nodes, the Midheaven
// and the houses need a birth time and city; they arrive with the full birth sky and its work reading.

const WORK_BODIES: [ChartBody, string, string][] = [
  ['sun', 'Sun', 'how you lead'],
  ['moon', 'Moon', 'what keeps you steady'],
  ['mercury', 'Mercury', 'how you think and talk'],
  ['jupiter', 'Jupiter', 'where you grow'],
  ['saturn', 'Saturn', 'how you commit'],
]

/** Badges and worded lines for a profile's chart half. Venus and Mars are never read on Team. PURE. */
export function dateChartReading(chart: NatalChart | null, birthDate: string | null): ChartReading {
  if (!chart) return { badges: [], lines: [], hasHouses: false }
  const lines: ChartReadingLine[] = WORK_BODIES.map(([body, label, note]) => ({ group: 'work', label, value: SIGN_INFO[chart.bodies[body].sign].label, note }))
  const cy = birthDate ? chineseYear(birthDate, chart.bodies.sun.lon) : null
  if (cy) lines.push({ group: 'design', label: 'Chinese year', value: `${cy.element} ${cy.animal}`, note: `${cy.polarity}, born ${cy.year}` })
  const badges = [`${SIGN_INFO[chart.bodies.sun.sign].label} Sun`, ...(cy ? [`${cy.element} ${cy.animal}`] : [])]
  return { badges, lines, hasHouses: false }
}
