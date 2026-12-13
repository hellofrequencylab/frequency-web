// THE PLAYER SYSTEM, the pure half (owner 2026-12-13, phases 1 and 2 of the Player System doc,
// https://claude.ai/artifact/S1yD14QwVt7Pa5hFyLyRSi). Each person on the Team writes a Player Card in their own
// words, and answers a three-minute weekly PULSE check-in. The card is the only new center; the Team page, the
// assign hint and the lead view read it.
//
// Rules from the owner's cards (12-13): the card comes first and lenses (astrology, Human Design, Chinese
// zodiac) are only prompts a person accepts; the whole Team can read every card. Nothing here ever decides a
// seat, a hire, pay or removal, and nothing here holds birth data.
//
// Pure: no React, no Supabase, no clock.

const MAX_LINE = 280

export const WORK_STAGES = [
  { key: 'spark', label: 'Spark', blurb: 'New ideas and what could be' },
  { key: 'shape', label: 'Shape', blurb: 'Testing ideas and choosing one' },
  { key: 'rally', label: 'Rally', blurb: 'Getting people moving' },
  { key: 'build', label: 'Build', blurb: 'Doing the work and helping it along' },
  { key: 'finish', label: 'Finish', blurb: 'Getting it over the line' },
] as const
export type WorkStage = (typeof WORK_STAGES)[number]['key']

export const DECIDE_STYLES = [
  { key: 'gut', label: 'I know on the spot', hint: 'knows on the spot' },
  { key: 'night', label: 'I need a night on big things', hint: 'needs a night on big decisions' },
  { key: 'talk', label: 'I talk it through first', hint: 'likes to talk a decision through' },
  { key: 'facts', label: 'I want the facts first', hint: 'wants the facts before deciding' },
] as const
export type DecideStyle = (typeof DECIDE_STYLES)[number]['key']

export const ASK_STYLES = [
  { key: 'direct', label: 'Just ask me', hint: 'likes a plain, direct ask' },
  { key: 'yesno', label: 'A yes or no question', hint: 'likes a yes or no question' },
  { key: 'invite', label: 'Invite me, rather than assign', hint: 'likes to be invited, not assigned' },
  { key: 'headsup', label: 'Give me a heads-up first', hint: 'likes a heads-up before an ask' },
] as const
export type AskStyle = (typeof ASK_STYLES)[number]['key']

export const BEST_HOURS = [
  { key: 'morning', label: 'Mornings' },
  { key: 'midday', label: 'Midday' },
  { key: 'afternoon', label: 'Afternoons' },
  { key: 'evening', label: 'Evenings' },
] as const
export type BestHour = (typeof BEST_HOURS)[number]['key']

/** The six reasons people give their time (the Volunteer Functions Inventory), in plain words. Pick up to two. */
export const MOTIVES = [
  { key: 'values', label: 'It matters to me' },
  { key: 'learning', label: 'Learning something new' },
  { key: 'growth', label: 'Growing as a person' },
  { key: 'career', label: 'My work or career' },
  { key: 'people', label: 'Being with people' },
  { key: 'steady', label: 'It helps me feel steady' },
] as const
export type Motive = (typeof MOTIVES)[number]['key']
export const MAX_MOTIVES = 2

export const LENS_SOURCES = ['astrology', 'human_design', 'chinese_zodiac'] as const
export type LensSource = (typeof LENS_SOURCES)[number]

export interface PlayerCard {
  /** "Give me": what helps this person do their best work. */
  give: string
  /** "Don't give me": what drains or derails them. */
  avoid: string
  /** How they like feedback. */
  feedback: string
  decide: DecideStyle | null
  ask: AskStyle | null
  hours: BestHour[]
  /** Hours a week they can give; null = not said (staff default to a full week elsewhere). */
  capacityHours: number | null
  motives: Motive[]
  /** Energy for each work stage, 1 (drains me) to 5 (lights me up). Missing = not rated. */
  stages: Partial<Record<WorkStage, number>>
  /** One sentence for this season. */
  growthEdge: string
  /** Lines a person ACCEPTED from a lens, in their own final words. Phase 3 fills this; never computed here. */
  lensLines: { source: LensSource; text: string }[]
}

export const EMPTY_CARD: PlayerCard = {
  give: '',
  avoid: '',
  feedback: '',
  decide: null,
  ask: null,
  hours: [],
  capacityHours: null,
  motives: [],
  stages: {},
  growthEdge: '',
  lensLines: [],
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const text = (v: unknown): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, MAX_LINE) : '')
function oneOf<T extends string>(keys: readonly { key: T }[], v: unknown): T | null {
  return keys.some((k) => k.key === v) ? (v as T) : null
}
function manyOf<T extends string>(keys: readonly { key: T }[], v: unknown, max = keys.length): T[] {
  if (!Array.isArray(v)) return []
  const out: T[] = []
  for (const k of keys) if (v.includes(k.key) && out.length < max) out.push(k.key)
  return out
}
const rating = (v: unknown): number | null => {
  const n = typeof v === 'string' ? Number(v) : v
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 5 ? n : null
}

/** Any stored or submitted value into a clean card. Unknown keys and bad values are dropped. PURE. */
export function sanitizeCard(raw: unknown): PlayerCard {
  if (!isObj(raw)) return { ...EMPTY_CARD, hours: [], motives: [], stages: {}, lensLines: [] }
  const stages: Partial<Record<WorkStage, number>> = {}
  const rawStages = isObj(raw.stages) ? raw.stages : {}
  for (const s of WORK_STAGES) {
    const r = rating(rawStages[s.key])
    if (r != null) stages[s.key] = r
  }
  const cap = typeof raw.capacityHours === 'string' ? Number(raw.capacityHours) : raw.capacityHours
  const lensLines = Array.isArray(raw.lensLines)
    ? raw.lensLines
        .filter(isObj)
        .map((l) => ({ source: (LENS_SOURCES as readonly string[]).includes(String(l.source)) ? (l.source as LensSource) : null, text: text(l.text) }))
        .filter((l): l is { source: LensSource; text: string } => !!l.source && !!l.text)
        .slice(0, 8)
    : []
  return {
    give: text(raw.give),
    avoid: text(raw.avoid),
    feedback: text(raw.feedback),
    decide: oneOf(DECIDE_STYLES, raw.decide),
    ask: oneOf(ASK_STYLES, raw.ask),
    hours: manyOf(BEST_HOURS, raw.hours),
    capacityHours: typeof cap === 'number' && Number.isFinite(cap) && cap >= 0 && cap <= 80 ? Math.round(cap) : null,
    motives: manyOf(MOTIVES, raw.motives, MAX_MOTIVES),
    stages,
    growthEdge: text(raw.growthEdge),
    lensLines,
  }
}

/** How much of the card is written, 0 to 8 parts. A card with 0 has not been started. PURE. */
export function cardParts(card: PlayerCard): number {
  return [
    card.give || card.avoid,
    card.feedback,
    card.decide,
    card.ask,
    card.hours.length > 0,
    card.capacityHours != null,
    card.motives.length > 0,
    Object.keys(card.stages).length > 0,
  ].filter(Boolean).length
}
export const CARD_PARTS = 8

const labelOf = <T extends string>(list: readonly { key: T; label: string }[], k: T) => list.find((x) => x.key === k)?.label ?? k

/** The stages this person rates 4 or 5, strongest first. PURE. */
export function strongStages(card: PlayerCard): WorkStage[] {
  return WORK_STAGES.map((s) => s.key)
    .filter((k) => (card.stages[k] ?? 0) >= 4)
    .sort((a, b) => (card.stages[b] ?? 0) - (card.stages[a] ?? 0))
}

/**
 * The one line shown beside an assign or on a teammate's card: how to ask this person.
 * "Ana likes a yes or no question and needs a night on big decisions. Best in the mornings."
 * Null when the card says nothing about asking, deciding or hours. PURE.
 */
export function askHint(name: string, card: PlayerCard): string | null {
  const first = name.trim().split(/\s+/)[0] || 'They'
  const ask = ASK_STYLES.find((a) => a.key === card.ask)?.hint
  const decide = DECIDE_STYLES.find((d) => d.key === card.decide)?.hint
  const parts: string[] = []
  if (ask && decide) parts.push(`${first} ${ask} and ${decide}.`)
  else if (ask || decide) parts.push(`${first} ${ask ?? decide}.`)
  if (card.hours.length > 0) {
    const hours = card.hours.map((h) => labelOf(BEST_HOURS, h).toLowerCase())
    parts.push(`Best in the ${hours.length === 1 ? hours[0] : `${hours.slice(0, -1).join(', ')} and ${hours.at(-1)}`}.`)
  }
  return parts.length ? parts.join(' ') : null
}

// ── The weekly check-in (PULSE: Presence, Unite, Lead, Settle, Exhale) ──────────────────────────────

export const CHECKIN_PROMPTS = [
  { key: 'loved', beat: 'Unite', label: 'What did you love last week?' },
  { key: 'drained', beat: 'Unite', label: 'What drained you?' },
  { key: 'topTwo', beat: 'Lead', label: 'Your top two this week' },
  { key: 'need', beat: 'Settle', label: 'What do you need?' },
  { key: 'drop', beat: 'Exhale', label: 'Anything to drop?' },
] as const
export type CheckinKey = (typeof CHECKIN_PROMPTS)[number]['key']
export type CheckinAnswers = Record<CheckinKey, string>

export const ENERGY_LABELS = ['Running on empty', 'Low', 'Steady', 'Good', 'Full of it'] as const

export interface Checkin {
  weekStart: string
  energy: number
  answers: CheckinAnswers
}

/** Clean check-in answers. PURE. */
export function sanitizeAnswers(raw: unknown): CheckinAnswers {
  const r = isObj(raw) ? raw : {}
  return Object.fromEntries(CHECKIN_PROMPTS.map((p) => [p.key, text(r[p.key])])) as CheckinAnswers
}

/** A 1 to 5 energy, or null. PURE. */
export const sanitizeEnergy = rating

/** The Monday (YYYY-MM-DD) of the week a day key falls in. PURE. */
export function weekStartOf(dayKey: string): string {
  const d = new Date(`${dayKey}T12:00:00Z`)
  const back = (d.getUTCDay() + 6) % 7
  d.setUTCDate(d.getUTCDate() - back)
  return d.toISOString().slice(0, 10)
}

/** The Monday before `weekStart`. PURE. */
export function previousWeek(weekStart: string): string {
  const d = new Date(`${weekStart}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() - 7)
  return d.toISOString().slice(0, 10)
}

/**
 * True when the three most recent weeks are three weeks in a row ending this week or last, each with energy
 * 2 or lower. The lead view shows "check in with them": a prompt to ask, never to act. PURE.
 */
export function lowEnergyRun(checkins: readonly Pick<Checkin, 'weekStart' | 'energy'>[], thisWeek: string): boolean {
  const byWeek = new Map(checkins.map((c) => [c.weekStart, c.energy]))
  for (const end of [thisWeek, previousWeek(thisWeek)]) {
    let w = end
    let run = 0
    while (run < 3 && (byWeek.get(w) ?? 99) <= 2) {
      run += 1
      w = previousWeek(w)
    }
    if (run >= 3) return true
  }
  return false
}

/** Consecutive weeks with a check-in, counting back from this week (or last week if this one is not in yet). PURE. */
export function checkinStreak(weeks: readonly string[], thisWeek: string): number {
  const set = new Set(weeks)
  let w = set.has(thisWeek) ? thisWeek : previousWeek(thisWeek)
  let n = 0
  while (set.has(w)) {
    n += 1
    w = previousWeek(w)
  }
  return n
}
