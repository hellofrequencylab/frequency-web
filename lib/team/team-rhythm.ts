// TEAM RHYTHM, the pure half (Birth Chart Resonance step T2, owner 2026-12-17: "Implement every suggested
// improvement and recommendation" and "Keep it on for teams"). Four things the Team uses week to week, each read
// from charts teammates chose to share:
//   1. checkInPrompt   the weekly check-in, its questions tuned to how the person decides (Human Design authority)
//   2. suggestBuddy    an onboarding buddy: the best chart fit who still has room
//   3. frictionWatch   a pair whose charts pull different ways AND who share a project with late work
//   4. roleFit         the Frequency seats a chart is wired for (Steward, Anchor, Connector, Keeper)
// Suggestions only: none of this assigns, removes, pays or seats anyone. No IO, safe anywhere.

import { humanDesignFromSky } from '@/lib/astrology/human-design'
import { signFromLongitude } from '@/lib/astrology/chart-data'
import { SIGN_INFO } from '@/lib/astrology/signs'
import type { BirthSky } from '@/lib/astrology/sky-data'
import { teamChemistry, teamPairHref, type TeamAstro, type TeamBoard, type TeamCard } from './team-core'

const first = (name: string) => name.split(/\s+/)[0]
/** Open to-dos plus active projects past which a teammate is full (the board's heavy line). */
const FULL_LOAD = 15
/** Below this a pair is a growth pair (personalityMatch's band edge). */
const STRETCH = 0.52

// ── 1. The weekly check-in ──────────────────────────────────────────────────────────────────────

export const ENERGY_LEVELS = [
  { value: 1, label: 'Running on empty' },
  { value: 2, label: 'Low' },
  { value: 3, label: 'Steady' },
  { value: 4, label: 'Good' },
  { value: 5, label: 'Full of it' },
] as const
/** At or under this, the Team page asks someone to check in on them. */
export const LOW_ENERGY = 2
export const CHECKIN_TEXT_MAX = 500

type CheckInPrompt = { lead: string; heavy: string; need: string; from: string | null }

const PROMPT_BY_AUTHORITY: Record<string, Omit<CheckInPrompt, 'from'>> = {
  Emotional: { lead: 'Your clarity comes in waves, so nothing here needs deciding today.', heavy: 'Where is your wave this week, and what feels heavy?', need: 'What can wait until you feel clear?' },
  Sacral: { lead: 'Go with your gut. The first answer is the right one.', heavy: 'What drained you this week?', need: 'Do you have energy for more next week? Yes or no, and what would light you up?' },
  Splenic: { lead: 'Trust the first instinct. Write it before you think it over.', heavy: 'What felt off this week?', need: 'What one thing should come off your plate?' },
  'Ego Manifested': { lead: 'Say what you actually want. A promise you want is a promise you keep.', heavy: 'What did you commit to that you no longer want?', need: 'What do you want to take on next week?' },
  'Ego Projected': { lead: 'Say what you actually want. Your will follows it.', heavy: 'What did you take on that you do not really want?', need: 'What would you love help with?' },
  'Self-Projected': { lead: 'Write it like you are saying it out loud. You will hear your answer.', heavy: 'Say it straight: how was this week?', need: 'What did you hear yourself say you need?' },
  'Mental (outer authority)': { lead: 'Write it the way you would talk it through with a friend.', heavy: 'What is still turning over in your head?', need: 'Who would you like to talk something through with?' },
  Lunar: { lead: 'Notice how the week felt around you, not just inside you.', heavy: 'Which room or which people felt heavy this week?', need: 'What decision would you like more time on?' },
}
const PLAIN_PROMPT: Omit<CheckInPrompt, 'from'> = { lead: 'Two minutes, once a week. Only Team admins read it.', heavy: 'What felt heavy this week?', need: 'What would help next week?' }

/** The weekly check-in questions for one person: tuned to their Human Design authority once a birth time is
 *  shared, plain otherwise. */
export function checkInPrompt(sky: BirthSky | null): CheckInPrompt {
  const hd = sky?.precision === 'timed' ? humanDesignFromSky(sky) : null
  const tuned = hd ? PROMPT_BY_AUTHORITY[hd.authority] : null
  return tuned ? { ...tuned, from: `${hd!.authority.replace(' (outer authority)', '')} authority` } : { ...PLAIN_PROMPT, from: null }
}

export type TeamCheckIn = { profileId: string; weekStart: string; energy: number; heavy: string; need: string }

/** A check-in form read back safe: energy 1 to 5, two short texts. Null when the energy is missing. */
export function readCheckIn(raw: { energy?: unknown; heavy?: unknown; need?: unknown }): Omit<TeamCheckIn, 'profileId' | 'weekStart'> | null {
  const energy = Number(raw.energy)
  if (!Number.isInteger(energy) || energy < 1 || energy > 5) return null
  const text = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, CHECKIN_TEXT_MAX) : '')
  return { energy, heavy: text(raw.heavy), need: text(raw.need) }
}

/** The Support this week lines from this week's check-ins: low energy first, then anyone who asked for help. */
export function checkInNeeds(cards: readonly TeamCard[], checkIns: readonly TeamCheckIn[]): { id: string; name: string; text: string }[] {
  const byId = new Map(cards.map((c) => [c.id, c]))
  return checkIns
    .flatMap((c) => {
      const card = byId.get(c.profileId)
      if (!card) return []
      const name = first(card.name)
      if (c.energy <= LOW_ENERGY) return [{ id: card.id, name: card.name, text: `${name} checked in ${ENERGY_LEVELS[c.energy - 1].label.toLowerCase()} this week${c.need ? `: "${c.need}"` : '.'}`, rank: c.energy }]
      if (c.need) return [{ id: card.id, name: card.name, text: `${name} asked: "${c.need}"`, rank: 9 }]
      return []
    })
    .sort((a, b) => a.rank - b.rank)
    .map(({ rank: _rank, ...rest }) => rest)
}

// ── 2. The onboarding buddy ─────────────────────────────────────────────────────────────────────

type Buddy = { id: string; name: string; score: number; reason: string }

/** The best buddy for a new teammate: someone with an account, a chart and room, ranked by work chemistry.
 *  Null when the new person has no chart or nobody fits. */
export function suggestBuddy(personId: string, cards: readonly TeamCard[], astro: ReadonlyMap<string, TeamAstro>): Buddy | null {
  const me = astro.get(personId) ?? null
  if (!me) return null
  const ranked = cards
    .filter((c) => c.id !== personId && !c.pending && c.todos.open + c.projects.open < FULL_LOAD)
    .flatMap((c) => {
      const m = teamChemistry(me, astro.get(c.id) ?? null)
      return m ? [{ id: c.id, name: c.name, score: m.score, reason: m.reason }] : []
    })
    .sort((a, b) => b.score - a.score)
  return ranked[0] ?? null
}

// ── 3. Friction, early ──────────────────────────────────────────────────────────────────────────

type Friction = { a: string; b: string; aName: string; bName: string; shared: number; text: string; href: string }

/** Growth pairs who share a project with late work: the pair's first thing to watch and a 15-minute sync.
 *  Late work = an overdue project they share, or both of them holding overdue to-dos. */
export function frictionWatch(cards: readonly TeamCard[], pairs: TeamBoard['pairs']): Friction[] {
  const byId = new Map(cards.map((c) => [c.id, c]))
  const ids = (c: TeamCard) => new Set(c.projects.ids ?? c.projects.list.map((p) => p.id))
  return pairs
    .flatMap((p) => {
      if (p.score >= STRETCH || p.watch.length === 0) return []
      const a = byId.get(p.a)
      const b = byId.get(p.b)
      if (!a || !b) return []
      const bIds = ids(b)
      const shared = [...ids(a)].filter((id) => bIds.has(id))
      if (shared.length === 0) return []
      const lateProject = [...a.projects.list, ...b.projects.list].some((x) => x.overdue && shared.includes(x.id))
      if (!lateProject && !(a.todos.overdue > 0 && b.todos.overdue > 0)) return []
      const an = first(a.name)
      const bn = first(b.name)
      const n = shared.length === 1 ? 'a project' : `${shared.length} projects`
      return [{ a: a.id, b: b.id, aName: an, bName: bn, shared: shared.length, href: teamPairHref(a.id, b.id), text: `${an} and ${bn} share ${n} with late work, and their charts pull different ways. ${p.watch[0]} A 15-minute sync helps.` }]
    })
    .sort((x, y) => y.shared - x.shared)
}

// ── 4. Role fit ─────────────────────────────────────────────────────────────────────────────────

export const SEATS = [
  { key: 'steward', label: 'Steward', blurb: 'holds the vision and sees the whole' },
  { key: 'anchor', label: 'Anchor', blurb: 'keeps a Circle or a rhythm running week after week' },
  { key: 'connector', label: 'Connector', blurb: 'brings people together and makes the introductions' },
  { key: 'keeper', label: 'Keeper', blurb: 'cares for the people and the space' },
] as const
type SeatKey = (typeof SEATS)[number]['key']

const TYPE_SEAT: Record<string, Partial<Record<SeatKey, number>>> = {
  Projector: { steward: 3, connector: 1 },
  Generator: { anchor: 3, keeper: 1 },
  'Manifesting Generator': { anchor: 2, connector: 2 },
  Manifestor: { steward: 2, connector: 2 },
  Reflector: { keeper: 3, steward: 1 },
}
const ELEMENT_SEAT: Record<string, SeatKey> = { fire: 'steward', earth: 'anchor', air: 'connector', water: 'keeper' }
const TYPE_WORD: Record<string, string> = { Projector: 'a Projector', Generator: 'a Generator', 'Manifesting Generator': 'a Manifesting Generator', Manifestor: 'a Manifestor', Reflector: 'a Reflector' }

type SeatFit = { key: SeatKey; label: string; blurb: string; why: string[] }

/** The two Frequency seats a chart fits best, each with what in the chart points there: Human Design type
 *  (weighs most), the Midheaven (public role) and the Moon (what feeds them). Date-only charts read the Sun
 *  for the Moon and skip the type and Midheaven. Null without a sky. */
export function roleFit(sky: BirthSky | null): SeatFit[] | null {
  if (!sky) return null
  const timed = sky.precision === 'timed'
  const hd = timed ? humanDesignFromSky(sky) : null
  const score: Record<SeatKey, number> = { steward: 0, anchor: 0, connector: 0, keeper: 0 }
  const why: Record<SeatKey, string[]> = { steward: [], anchor: [], connector: [], keeper: [] }
  if (hd) {
    for (const [k, v] of Object.entries(TYPE_SEAT[hd.type] ?? {}) as [SeatKey, number][]) {
      score[k] += v
      why[k].push(`${TYPE_WORD[hd.type]}`)
    }
  }
  const mc = timed && sky.angles ? signFromLongitude(sky.angles.mc) : null
  if (mc) {
    const k = ELEMENT_SEAT[SIGN_INFO[mc].element]
    score[k] += 2
    why[k].push(`Midheaven in ${SIGN_INFO[mc].label}`)
  }
  const heart = signFromLongitude(timed ? sky.personality.moon : sky.personality.sun)
  const hk = ELEMENT_SEAT[SIGN_INFO[heart].element]
  score[hk] += 1
  why[hk].push(`${timed ? 'Moon' : 'Sun'} in ${SIGN_INFO[heart].label}`)
  return SEATS.filter((s) => score[s.key] > 0)
    .sort((a, b) => score[b.key] - score[a.key] || SEATS.indexOf(a) - SEATS.indexOf(b))
    .slice(0, 2)
    .map((s) => ({ key: s.key, label: s.label, blurb: s.blurb, why: why[s.key] }))
}
