// Human Design, ported from Onesky (hellofrequencylab/energetics src/lib/systems/human-design).
// Pure: derives the BodyGraph from a stored BirthSky (personality + design longitudes), no
// ephemeris import. Only TIMED skies carry a design side, so a date-only sky yields null:
// gates move a degree a day for the Sun and ~13 for the Moon, and a guessed time would invent
// a chart.
//
// Reference tables are the standard Rave Mandala wheel, 36 channels and 9 center memberships,
// as Onesky compiled them. Anchors checked in human-design.test.ts: Gate 41 starts at 2°00'
// Aquarius, Gate 1 at 13°15' Scorpio, Gate 2 at 13°15' Taurus; every gate sits in exactly one
// center; every channel joins two distinct centers.

import { norm360, type BirthSky, type SkyLongitudes } from './sky-data'

export type CenterId =
  | 'Head' | 'Ajna' | 'Throat' | 'G' | 'Heart' | 'Sacral' | 'SolarPlexus' | 'Spleen' | 'Root'

export const CENTERS: CenterId[] = [
  'Head', 'Ajna', 'Throat', 'G', 'Heart', 'Sacral', 'SolarPlexus', 'Spleen', 'Root',
]

export const CENTER_LABEL: Record<CenterId, string> = {
  Head: 'Head', Ajna: 'Ajna', Throat: 'Throat', G: 'G (identity)', Heart: 'Heart (will)',
  Sacral: 'Sacral', SolarPlexus: 'Solar Plexus', Spleen: 'Spleen', Root: 'Root',
}

const MOTORS: CenterId[] = ['Sacral', 'Heart', 'SolarPlexus', 'Root']

/** The 64 gates in zodiacal order from Gate 41 at 2°00' Aquarius (302°); 5.625° each. */
const GATE_WHEEL = [
  41, 19, 13, 49, 30, 55, 37, 63, 22, 36, 25, 17, 21, 51, 42, 3, 27, 24, 2, 23,
  8, 20, 16, 35, 45, 12, 15, 52, 39, 53, 62, 56, 31, 33, 7, 4, 29, 59, 40, 64,
  47, 6, 46, 18, 48, 57, 32, 50, 28, 44, 1, 43, 14, 34, 9, 5, 26, 11, 10, 58,
  38, 54, 61, 60,
]
const WHEEL_START = 302

export const CENTER_GATES: Record<CenterId, number[]> = {
  Head: [64, 61, 63],
  Ajna: [47, 24, 4, 17, 11, 43],
  Throat: [62, 23, 56, 35, 12, 45, 33, 8, 31, 20, 16],
  G: [7, 1, 13, 10, 25, 46, 2, 15],
  Heart: [21, 40, 26, 51],
  Sacral: [34, 5, 14, 29, 59, 9, 3, 42, 27],
  SolarPlexus: [6, 37, 22, 36, 30, 55, 49],
  Spleen: [48, 57, 44, 50, 18, 28, 32],
  Root: [53, 60, 52, 19, 39, 41, 58, 38, 54],
}

export const GATE_CENTER: Record<number, CenterId> = (() => {
  const map: Record<number, CenterId> = {}
  for (const c of CENTERS) for (const g of CENTER_GATES[c]) map[g] = c
  return map
})()

/** The 36 channels, as gate pairs. */
export const CHANNELS: [number, number][] = [
  [1, 8], [2, 14], [3, 60], [4, 63], [5, 15], [6, 59], [7, 31], [9, 52],
  [10, 20], [10, 34], [10, 57], [11, 56], [12, 22], [13, 33], [16, 48], [17, 62],
  [18, 58], [19, 49], [20, 34], [20, 57], [21, 45], [23, 43], [24, 61], [25, 51],
  [26, 44], [27, 50], [28, 38], [29, 46], [30, 41], [32, 54], [34, 57], [35, 36],
  [37, 40], [39, 55], [42, 53], [47, 64],
]

const channelKey = ([a, b]: [number, number]): string => `${Math.min(a, b)}-${Math.max(a, b)}`

const GATE_ARC = 360 / 64
const LINE_ARC = GATE_ARC / 6

export function gateLine(longitude: number): { gate: number; line: number } {
  const offset = norm360(longitude - WHEEL_START)
  const idx = Math.floor(offset / GATE_ARC) % 64
  const line = Math.floor((offset - idx * GATE_ARC) / LINE_ARC) + 1
  return { gate: GATE_WHEEL[idx], line: Math.min(6, line) }
}

type HdType = 'Manifestor' | 'Generator' | 'Manifesting Generator' | 'Projector' | 'Reflector'

interface HdActivation {
  body: string
  side: 'personality' | 'design'
  gate: number
  line: number
}

export interface HumanDesignChart {
  type: HdType
  strategy: string
  authority: string
  profile: string
  definition: string
  definedCenters: CenterId[]
  openCenters: CenterId[]
  /** Defined channels as 'a-b' keys (low gate first). */
  channels: string[]
  /** Every activated gate, sorted. */
  gates: number[]
  incarnationCross: [number, number, number, number]
  activations: HdActivation[]
}

const STRATEGY: Record<HdType, string> = {
  Manifestor: 'Inform, then act',
  Generator: 'Wait to respond',
  'Manifesting Generator': 'Respond, then inform',
  Projector: 'Wait for the invitation',
  Reflector: 'Wait a lunar cycle',
}

function activationsFor(lons: SkyLongitudes, side: HdActivation['side']): HdActivation[] {
  const points: [string, number][] = [
    ['Sun', lons.sun],
    ['Earth', norm360(lons.sun + 180)],
    ['Moon', lons.moon],
    ['North Node', lons.northNode],
    ['South Node', norm360(lons.northNode + 180)],
    ['Mercury', lons.mercury],
    ['Venus', lons.venus],
    ['Mars', lons.mars],
    ['Jupiter', lons.jupiter],
    ['Saturn', lons.saturn],
    ['Uranus', lons.uranus],
    ['Neptune', lons.neptune],
    ['Pluto', lons.pluto],
  ]
  return points.map(([body, lon]) => ({ body, side, ...gateLine(lon) }))
}

/** Defined channels for a set of active gates. */
function definedChannelsFor(gates: Set<number>): [number, number][] {
  return CHANNELS.filter(([a, b]) => gates.has(a) && gates.has(b))
}

function centersOf(channels: [number, number][]): Set<CenterId> {
  const out = new Set<CenterId>()
  for (const [a, b] of channels) {
    out.add(GATE_CENTER[a])
    out.add(GATE_CENTER[b])
  }
  return out
}

function componentCount(defined: Set<CenterId>, channels: [number, number][]): number {
  const parent = new Map<CenterId, CenterId>([...defined].map((c) => [c, c]))
  const find = (c: CenterId): CenterId => {
    let r = c
    while (parent.get(r) !== r) r = parent.get(r) as CenterId
    return r
  }
  for (const [a, b] of channels) parent.set(find(GATE_CENTER[a]), find(GATE_CENTER[b]))
  return new Set([...defined].map(find)).size
}

function motorToThroat(defined: Set<CenterId>, channels: [number, number][]): boolean {
  if (!defined.has('Throat')) return false
  const adj = new Map<CenterId, CenterId[]>()
  for (const [g1, g2] of channels) {
    const a = GATE_CENTER[g1]
    const b = GATE_CENTER[g2]
    adj.set(a, [...(adj.get(a) ?? []), b])
    adj.set(b, [...(adj.get(b) ?? []), a])
  }
  const seen = new Set<CenterId>(['Throat'])
  const stack: CenterId[] = ['Throat']
  while (stack.length) {
    const cur = stack.pop() as CenterId
    if (MOTORS.includes(cur)) return true
    for (const n of adj.get(cur) ?? []) {
      if (!seen.has(n)) {
        seen.add(n)
        stack.push(n)
      }
    }
  }
  return false
}

/** Type from a defined-center set + channels. Shared by the single chart and the pair. */
export function typeFor(defined: Set<CenterId>, channels: [number, number][]): HdType {
  if (defined.size === 0) return 'Reflector'
  const m2t = motorToThroat(defined, channels)
  if (defined.has('Sacral')) return m2t ? 'Manifesting Generator' : 'Generator'
  return m2t ? 'Manifestor' : 'Projector'
}

/** The BodyGraph for a stored sky. Null for a date-only sky (no design side). */
export function humanDesignFromSky(sky: BirthSky | null | undefined): HumanDesignChart | null {
  if (!sky || sky.precision !== 'timed' || !sky.design) return null
  const activations = [...activationsFor(sky.personality, 'personality'), ...activationsFor(sky.design, 'design')]
  const gateSet = new Set(activations.map((a) => a.gate))
  const channels = definedChannelsFor(gateSet)
  const defined = centersOf(channels)
  const type = typeFor(defined, channels)

  let authority: string
  if (type === 'Reflector') authority = 'Lunar'
  else if (defined.has('SolarPlexus')) authority = 'Emotional'
  else if (defined.has('Sacral')) authority = 'Sacral'
  else if (defined.has('Spleen')) authority = 'Splenic'
  else if (defined.has('Heart')) authority = type === 'Manifestor' ? 'Ego Manifested' : 'Ego Projected'
  else if (defined.has('G')) authority = 'Self-Projected'
  else authority = 'Mental (outer authority)'

  const find = (body: string, side: HdActivation['side']) =>
    activations.find((a) => a.body === body && a.side === side) as HdActivation
  const profile = `${find('Sun', 'personality').line}/${find('Sun', 'design').line}`
  const count = componentCount(defined, channels)
  const definition = ['None', 'Single', 'Split', 'Triple Split', 'Quadruple Split'][count] ?? 'Quadruple Split'

  return {
    type,
    strategy: STRATEGY[type],
    authority,
    profile,
    definition,
    definedCenters: CENTERS.filter((c) => defined.has(c)),
    openCenters: CENTERS.filter((c) => !defined.has(c)),
    channels: channels.map(channelKey),
    gates: [...gateSet].sort((a, b) => a - b),
    incarnationCross: [
      find('Sun', 'personality').gate,
      find('Earth', 'personality').gate,
      find('Sun', 'design').gate,
      find('Earth', 'design').gate,
    ],
    activations,
  }
}


// ── Pairing (new: Onesky reads one chart only) ──────────────────────────────────────────
// The four classic connection kinds between two BodyGraphs, per channel:
//  - electromagnetic: each person holds ONE gate of the channel (attraction, spark)
//  - companionship:   both hold the whole channel (easy common ground)
//  - dominance:       one holds the whole channel, the other neither gate (one leads there)
//  - compromise:      one holds the whole channel, the other only one gate (one bends)

export interface HdPairing {
  electromagnetic: string[]
  companionship: string[]
  dominance: { channel: string; holder: 'a' | 'b' }[]
  compromise: { channel: string; holder: 'a' | 'b' }[]
  /** Centers open in one person and defined in the other (who amplifies whom). */
  conditioning: { center: CenterId; definedIn: 'a' | 'b' }[]
  /** Centers open in both: what neither brings (the shared blind spot). */
  bothOpen: CenterId[]
  /** The combined chart's Type when the two are together. */
  compositeType: HdType
  compositeDefined: CenterId[]
}

export function pairHumanDesign(a: HumanDesignChart, b: HumanDesignChart): HdPairing {
  const ga = new Set(a.gates)
  const gb = new Set(b.gates)
  const out: HdPairing = {
    electromagnetic: [], companionship: [], dominance: [], compromise: [],
    conditioning: [], bothOpen: [], compositeType: 'Reflector', compositeDefined: [],
  }
  for (const ch of CHANNELS) {
    const [x, y] = ch
    const key = channelKey(ch)
    const aFull = ga.has(x) && ga.has(y)
    const bFull = gb.has(x) && gb.has(y)
    const aAny = ga.has(x) || ga.has(y)
    const bAny = gb.has(x) || gb.has(y)
    if (aFull && bFull) out.companionship.push(key)
    else if (aFull) (bAny ? out.compromise : out.dominance).push({ channel: key, holder: 'a' })
    else if (bFull) (aAny ? out.compromise : out.dominance).push({ channel: key, holder: 'b' })
    // Neither holds the whole channel here, so one gate each means the spark.
    else if ((ga.has(x) && gb.has(y)) || (ga.has(y) && gb.has(x))) out.electromagnetic.push(key)
  }
  const da = new Set(a.definedCenters)
  const db = new Set(b.definedCenters)
  for (const c of CENTERS) {
    if (da.has(c) && !db.has(c)) out.conditioning.push({ center: c, definedIn: 'a' })
    else if (db.has(c) && !da.has(c)) out.conditioning.push({ center: c, definedIn: 'b' })
    else if (!da.has(c) && !db.has(c)) out.bothOpen.push(c)
  }
  const union = new Set([...ga, ...gb])
  const compChannels = definedChannelsFor(union)
  const compCenters = centersOf(compChannels)
  out.compositeType = typeFor(compCenters, compChannels)
  out.compositeDefined = CENTERS.filter((c) => compCenters.has(c))
  return out
}
