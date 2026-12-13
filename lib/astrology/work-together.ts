// The work-together lens: how two people's skies meet, for teams, volunteers and
// collaborators. Pure, over two stored BirthSky values (./sky-data), no ephemeris import.
//
// Owner 2026-12-13: no romantic matching on the Team tab, and as much astrology and Human
// Design as we can get, work-based, like the North Node. So: no Venus or Mars pair at all, no
// "attraction" language; one person's planets on the other's North Node read as growth.
// Three independent readings, each attributed, never one blended verdict (Onesky's rule):
//  1. Western: cross-chart aspects between the work bodies (plus outer planets, the Node and,
//     for timed charts, the angles).
//  2. Human Design: the channel connections and center conditioning (./human-design).
//  3. Chinese year: animal and element relations (./chinese-zodiac).
// `score` exists only so a list can be sorted. It is the mean of whatever readings both
// people have, so a richer chart never wins by having more data.

import { aspectScore } from './synastry'
import { CENTER_LABEL, humanDesignFromSky, pairHumanDesign, type HumanDesignChart, type HdPairing } from './human-design'
import { chineseYear, pairChinese, type ChinesePairing, type ChineseYear } from './chinese-zodiac'
import { norm360, type BirthSky, type SkyBody } from './sky-data'

type WorkSystem = 'western' | 'human-design' | 'chinese'

interface WorkNote {
  system: WorkSystem
  kind: 'strength' | 'friction'
  text: string
  /** How strongly this note reads, in [0,1]; used to order notes. */
  weight: number
}

interface WorkTogether {
  score: number
  /** Which systems both people had enough data for. */
  systems: WorkSystem[]
  notes: WorkNote[]
  humanDesign?: HdPairing
  chinese?: ChinesePairing
}

export interface WorkPerson {
  sky: BirthSky
  /** The 'YYYY-MM-DD' birth date (for the Chinese year). */
  birthDate: string
}

type Point = SkyBody | 'asc' | 'mc'

/** Work pairs: weight, and the plain-language read when the angle flows or grinds. */
const WORK_PAIRS: [Point, Point, number, string, string][] = [
  ['sun', 'sun', 0.16, 'your core drives point the same way', 'your core drives pull in different directions'],
  ['moon', 'moon', 0.12, 'you settle and recharge in similar ways', 'you need different things to feel settled'],
  ['sun', 'moon', 0.1, 'one of you naturally steadies the other', 'one of you can unsettle the other without meaning to'],
  ['mercury', 'mercury', 0.14, 'you think and talk on the same wavelength', 'you process and explain things differently'],
  ['sun', 'mercury', 0.06, 'ideas land easily between you', 'ideas can get lost in translation'],
  ['jupiter', 'sun', 0.06, 'one of you widens the other\'s sense of what is possible', 'one of you can overpromise for the other'],
  ['saturn', 'sun', 0.08, 'one of you brings the other structure', 'one of you can feel like a brake on the other'],
  ['saturn', 'saturn', 0.06, 'you share a sense of duty and timing', 'you measure commitment differently'],
  ['asc', 'asc', 0.05, 'you come across in compatible ways', 'first impressions of each other can misfire'],
  ['mc', 'sun', 0.05, 'one of you fits the other\'s working ambitions', 'your public goals compete a little'],
]

function lonOf(sky: BirthSky, p: Point): number | null {
  if (p === 'asc' || p === 'mc') return sky.angles ? sky.angles[p] : null
  // The Moon in a date-only sky can be off by a sign; it still reads, at half weight below.
  return sky.personality[p]
}

function western(a: BirthSky, b: BirthSky): { score: number; notes: WorkNote[] } {
  let total = 0
  let weight = 0
  const notes: WorkNote[] = []
  const seen = new Set<string>()
  for (const [pa, pb, w0, good, hard] of WORK_PAIRS) {
    // Asymmetric pairs read both ways (A's Saturn to B's Sun, and B's Saturn to A's Sun).
    const directions: [Point, Point][] = pa === pb ? [[pa, pb]] : [[pa, pb], [pb, pa]]
    for (const [x, y] of directions) {
      const la = lonOf(a, x)
      const lb = lonOf(b, y)
      if (la === null || lb === null) continue
      const dateOnlyMoon = (x === 'moon' && a.precision !== 'timed') || (y === 'moon' && b.precision !== 'timed')
      const w = (dateOnlyMoon ? w0 / 2 : w0) / directions.length
      const s = aspectScore(la, lb)
      total += w * s
      weight += w
      if (seen.has(good)) continue
      if (s >= 0.75) {
        notes.push({ system: 'western', kind: 'strength', text: good, weight: s * w0 })
        seen.add(good)
      } else if (isHardAspect(la, lb)) {
        notes.push({ system: 'western', kind: 'friction', text: hard, weight: (1 - s) * w0 })
        seen.add(good)
      }
    }
  }
  return { score: weight ? total / weight : 0.5, notes }
}

const NODE_TOUCHERS: [SkyBody, string][] = [
  ['sun', 'Sun'], ['moon', 'Moon'], ['mercury', 'Mercury'], ['jupiter', 'Jupiter'], ['saturn', 'Saturn'],
]

/** One person's planets conjunct (within 5 degrees) the other's North Node: that person
 *  embodies the other's growth path, the classic work-and-purpose contact. */
function nodeContacts(a: BirthSky, b: BirthSky): { score: number; notes: WorkNote[] } {
  const notes: WorkNote[] = []
  let hits = 0
  for (const [giver, receiver] of [[a, b], [b, a]] as const) {
    for (const [body, label] of NODE_TOUCHERS) {
      if (body === 'moon' && giver.precision !== 'timed') continue
      const sep = Math.min(norm360(giver.personality[body] - receiver.personality.northNode), norm360(receiver.personality.northNode - giver.personality[body]))
      if (sep <= 5) {
        hits++
        notes.push({
          system: 'western', kind: 'strength', weight: 0.7 + (5 - sep) * 0.05,
          text: `one of you has their ${label} on the other's North Node, so they model the growth the other is reaching for`,
        })
      }
    }
  }
  return { score: Math.min(1, 0.5 + 0.15 * hits), notes }
}

/** Within 6 degrees of a square or opposition. */
function isHardAspect(la: number, lb: number): boolean {
  const sep = Math.min(norm360(la - lb), norm360(lb - la))
  return Math.abs(sep - 90) <= 6 || Math.abs(sep - 180) <= 6
}

const CHANNEL_SPARK = 'you complete each other\'s channels'

function humanDesign(a: HumanDesignChart, b: HumanDesignChart): { score: number; notes: WorkNote[]; pairing: HdPairing } {
  const p = pairHumanDesign(a, b)
  const notes: WorkNote[] = []
  if (p.electromagnetic.length) {
    notes.push({
      system: 'human-design', kind: 'strength', weight: Math.min(1, 0.4 + 0.15 * p.electromagnetic.length),
      text: `${CHANNEL_SPARK} (${p.electromagnetic.join(', ')}), so together you switch on energy neither has alone`,
    })
  }
  if (p.companionship.length) {
    notes.push({
      system: 'human-design', kind: 'strength', weight: Math.min(1, 0.3 + 0.1 * p.companionship.length),
      text: `you share channels ${p.companionship.join(', ')}, easy common ground`,
    })
  }
  if (p.compromise.length) {
    notes.push({
      system: 'human-design', kind: 'friction', weight: Math.min(1, 0.3 + 0.1 * p.compromise.length),
      text: `on ${p.compromise.map((c) => c.channel).join(', ')} one of you tends to bend to the other, so name who leads`,
    })
  }
  if (p.bothOpen.length >= 3) {
    notes.push({
      system: 'human-design', kind: 'friction', weight: 0.3 + 0.05 * p.bothOpen.length,
      text: `neither of you brings a defined ${p.bothOpen.map((c) => CENTER_LABEL[c]).join(', ')}, so a third teammate helps there`,
    })
  }
  const typeNote = TYPE_PAIR[[a.type, b.type].sort().join('|')]
  if (typeNote) notes.push({ system: 'human-design', ...typeNote })

  const connections = p.electromagnetic.length + p.companionship.length
  const score = Math.max(0, Math.min(1, 0.45 + 0.08 * connections - 0.04 * p.compromise.length + (typeNote?.kind === 'strength' ? 0.1 : 0)))
  return { score, notes, pairing: p }
}

/** Classic working-pair reads for HD Types, keyed by the two Types sorted. */
const TYPE_PAIR: Record<string, Omit<WorkNote, 'system'>> = {
  'Generator|Projector': { kind: 'strength', weight: 0.6, text: 'a Projector guides, a Generator builds: invite the guidance, then respond' },
  'Manifesting Generator|Projector': { kind: 'strength', weight: 0.6, text: 'a Projector focuses a Manifesting Generator\'s speed, when invited' },
  'Generator|Manifestor': { kind: 'strength', weight: 0.5, text: 'a Manifestor starts, a Generator sustains, as long as the Manifestor informs first' },
  'Manifestor|Manifestor': { kind: 'friction', weight: 0.5, text: 'two initiators: tell each other before you act, or you will start in different directions' },
  'Projector|Projector': { kind: 'friction', weight: 0.4, text: 'two guides and no engine: pair this duo with a Generator to get things built' },
  'Generator|Generator': { kind: 'strength', weight: 0.4, text: 'two steady builders who can work long hours side by side' },
  'Manifesting Generator|Manifesting Generator': { kind: 'strength', weight: 0.4, text: 'two fast multitaskers: check in so you do not skip steps' },
  'Generator|Manifesting Generator': { kind: 'strength', weight: 0.4, text: 'shared sustainable energy; the Generator keeps the pace steady' },
  'Projector|Reflector': { kind: 'strength', weight: 0.4, text: 'both read people well; give decisions time' },
}

const ANIMAL_TEXT: Record<string, Omit<WorkNote, 'system'> | null> = {
  'six-harmony': { kind: 'strength', weight: 0.6, text: 'your Chinese signs are a natural pair (six harmonies)' },
  trine: { kind: 'strength', weight: 0.5, text: 'your Chinese signs share a trine, the same instincts' },
  same: { kind: 'strength', weight: 0.3, text: 'same Chinese sign, so you understand each other\'s style' },
  clash: { kind: 'friction', weight: 0.5, text: 'your Chinese signs clash: good debate, agree on who decides' },
  harm: { kind: 'friction', weight: 0.3, text: 'your Chinese signs can rub, so say things plainly' },
  neutral: null,
}

function chinese(a: ChineseYear, b: ChineseYear): { score: number; notes: WorkNote[]; pairing: ChinesePairing } {
  const p = pairChinese(a, b)
  const notes: WorkNote[] = []
  const at = ANIMAL_TEXT[p.animals]
  if (at) notes.push({ system: 'chinese', ...at })
  if (p.elements === 'a-feeds-b' || p.elements === 'b-feeds-a') {
    const [from, to] = p.elements === 'a-feeds-b' ? [a, b] : [b, a]
    notes.push({ system: 'chinese', kind: 'strength', weight: 0.35, text: `${from.element} feeds ${to.element}: one of you fuels the other's work` })
  } else if (p.elements === 'a-checks-b' || p.elements === 'b-checks-a') {
    const [from, to] = p.elements === 'a-checks-b' ? [a, b] : [b, a]
    notes.push({ system: 'chinese', kind: 'friction', weight: 0.3, text: `${from.element} checks ${to.element}: useful edits, if delivered gently` })
  }
  const base = { 'six-harmony': 0.85, trine: 0.8, same: 0.65, neutral: 0.55, harm: 0.4, clash: 0.3 }[p.animals]
  const el = p.elements === 'same' ? 0.05 : p.elements.includes('feeds') ? 0.1 : -0.05
  return { score: Math.max(0, Math.min(1, base + el)), notes, pairing: p }
}

/** The full work-together read for two people. Symmetric in score; null when either lacks a sky. */
export function workTogether(a: WorkPerson | null, b: WorkPerson | null): WorkTogether | null {
  if (!a || !b) return null
  const parts: number[] = []
  const systems: WorkSystem[] = []
  const notes: WorkNote[] = []
  const out: WorkTogether = { score: 0.5, systems, notes }

  const w = western(a.sky, b.sky)
  const nodes = nodeContacts(a.sky, b.sky)
  // Node contacts lift the Western reading but never sink it: no contact is the usual case.
  parts.push(nodes.notes.length ? (w.score * 2 + nodes.score) / 3 : w.score)
  systems.push('western')
  notes.push(...w.notes, ...nodes.notes)

  const hdA = humanDesignFromSky(a.sky)
  const hdB = humanDesignFromSky(b.sky)
  if (hdA && hdB) {
    const h = humanDesign(hdA, hdB)
    parts.push(h.score)
    systems.push('human-design')
    notes.push(...h.notes)
    out.humanDesign = h.pairing
  }

  const cyA = chineseYear(a.birthDate, a.sky.personality.sun)
  const cyB = chineseYear(b.birthDate, b.sky.personality.sun)
  if (cyA && cyB) {
    const c = chinese(cyA, cyB)
    parts.push(c.score)
    systems.push('chinese')
    notes.push(...c.notes)
    out.chinese = c.pairing
  }

  out.score = Math.round((parts.reduce((s, x) => s + x, 0) / parts.length) * 1000) / 1000
  notes.sort((x, y) => y.weight - x.weight || x.text.localeCompare(y.text))
  return out
}

/** The single best line for a compact card: the strongest strength, else the strongest note. */
export function workTogetherHeadline(w: WorkTogether | null): string | null {
  if (!w || !w.notes.length) return null
  return (w.notes.find((n) => n.kind === 'strength') ?? w.notes[0]).text
}
