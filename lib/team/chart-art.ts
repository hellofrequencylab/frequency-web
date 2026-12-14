// THE CHART ART, the pure half (owner 2026-12-14: "the most beautiful and interactive birth chart wheel, as well as
// human design chart as possible", then "make it more readable", "wider / shorter", "better connectors").
// Concept and its passes: https://claude.ai/artifact/Chr3mydRxLVKLZ6kHCvZiQ (Charts board, pass 9).
//
// This file turns a computed birth sky (lib/astrology, never re-derived here) into drawing geometry: where each
// sign, planet, aspect line, center, channel and gate sits. The two components in components/team draw it.
// Readability rules from the passes, kept here so no drawing can drift from them:
//   - the wheel runs the real way round: Rising on the left, signs counterclockwise, Midheaven up top;
//   - whole sign houses, like the work reading (lib/astrology/work-reading.ts);
//   - only tight aspects (orb 4 or less) draw by default; tapping a planet lights all of its aspects;
//   - the six work planets are big; outer planets and Venus and Mars shrink and fade back;
//   - the bodygraph keeps the standard gate places, on an even grid, wide and short, with plain center names.
// Pure: no React, no Supabase, no clock.

import type { BirthSky, SkyBody } from '@/lib/astrology/sky-data'
import { CHANNELS, type HumanDesignChart, type CenterId } from '@/lib/astrology/human-design'

const r1 = (n: number) => Math.round(n * 10) / 10

// ── The wheel ──

const SIGN_GLYPHS = ['♈', '♉', '♊', '♋', '♌', '♍', '♎', '♏', '♐', '♑', '♒', '♓'] as const
export const SIGN_NAMES = ['Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo', 'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'] as const
export type Element = 'fire' | 'earth' | 'air' | 'water'
const ELEMENTS: Element[] = ['fire', 'earth', 'air', 'water']

const WHEEL_BODIES: { key: SkyBody; glyph: string; name: string; work: boolean }[] = [
  { key: 'sun', glyph: '☉', name: 'Sun', work: true },
  { key: 'moon', glyph: '☽', name: 'Moon', work: true },
  { key: 'mercury', glyph: '☿', name: 'Mercury', work: true },
  { key: 'venus', glyph: '♀', name: 'Venus', work: false },
  { key: 'mars', glyph: '♂', name: 'Mars', work: false },
  { key: 'jupiter', glyph: '♃', name: 'Jupiter', work: true },
  { key: 'saturn', glyph: '♄', name: 'Saturn', work: true },
  { key: 'uranus', glyph: '♅', name: 'Uranus', work: false },
  { key: 'neptune', glyph: '♆', name: 'Neptune', work: false },
  { key: 'pluto', glyph: '♇', name: 'Pluto', work: false },
  { key: 'northNode', glyph: '☊', name: 'North Node', work: true },
]

/** What each body says about someone at work, in plain words (the line under the wheel when it is tapped). */
export const BODY_AT_WORK: Record<SkyBody, string> = {
  sun: 'What lights them up and what they want to be known for.',
  moon: 'What they need to feel settled, and how they recharge.',
  mercury: 'How they think, talk and take in new information.',
  venus: 'What they find beautiful and how they warm to people.',
  mars: 'How they push, compete and get moving.',
  jupiter: 'Where they grow and where they are generous.',
  saturn: 'Where they are serious, careful and slow to build.',
  uranus: 'Where they break the pattern.',
  neptune: 'Where they dream and where they blur the lines.',
  pluto: 'Where they go deep and want real change.',
  northNode: 'The direction they are growing toward.',
}

export type AspectKind = 'conjunction' | 'opposition' | 'trine' | 'square' | 'sextile'
const ASPECTS: { angle: number; kind: AspectKind; orb: number }[] = [
  { angle: 0, kind: 'conjunction', orb: 8 },
  { angle: 180, kind: 'opposition', orb: 8 },
  { angle: 120, kind: 'trine', orb: 7 },
  { angle: 90, kind: 'square', orb: 7 },
  { angle: 60, kind: 'sextile', orb: 5 },
]
/** Aspects this tight draw on the wheel before anyone taps. */
export const TIGHT_ORB = 4
/** What each kind means at work, in plain words (the key under the wheel). */
const ASPECT_WORDS: Record<AspectKind, string> = {
  conjunction: 'blends',
  trine: 'flows',
  sextile: 'opens doors',
  square: 'pushes',
  opposition: 'balances',
}

const norm = (d: number) => ((d % 360) + 360) % 360
const sep = (a: number, b: number) => {
  const d = Math.abs(norm(a) - norm(b)) % 360
  return Math.min(d, 360 - d)
}

type WheelAspect = { a: SkyBody; b: SkyBody; kind: AspectKind; word: string; orb: number; tight: boolean; x1: number; y1: number; x2: number; y2: number }
export type WheelPlanet = {
  key: SkyBody
  glyph: string
  name: string
  work: boolean
  /** What this body says about them at work. */
  atWork: string
  lon: number
  sign: string
  degree: number
  /** House by whole signs from Rising; null without a birth time and place. */
  house: number | null
  /** The glyph's spot (nudged apart from neighbours) and its exact spot on the rim and the aspect circle. */
  x: number
  y: number
  degreeX: number
  degreeY: number
  tick: [number, number, number, number]
  leader: [number, number, number, number]
  dotX: number
  dotY: number
}
export type WheelArt = {
  size: number
  cx: number
  /** outer and signInner bound the sign band; house bounds the house-number band inside the aspect circle. */
  rings: { outer: number; signInner: number; aspect: number; house: number }
  signs: { index: number; name: string; glyph: string; element: Element; path: string; x: number; y: number }[]
  ticks: [number, number, number, number][]
  houses: { n: number; x: number; y: number }[]
  /** Whole sign house lines, from the house band out to the sign band. */
  cusps: [number, number, number, number][]
  angles: { key: 'asc' | 'mc' | 'dsc' | 'ic'; label: string | null; detail: string | null; line: [number, number, number, number]; x: number; y: number }[]
  planets: WheelPlanet[]
  aspects: WheelAspect[]
  /** True when there is a birth time and place, so Rising, Midheaven and the houses are real. */
  timed: boolean
  /** Text sizes, in the drawing's own units (they scale with the wheel). */
  text: typeof WHEEL_TEXT
}
const WHEEL_TEXT = { sign: 20, house: 11, angle: 12, angleDetail: 11, glyph: 19, glyphMinor: 13, degree: 12, degreeMinor: 10 } as const

/** Every major aspect between the eleven bodies, tightest first. */
export function wheelAspects(lon: Record<SkyBody, number>): { a: SkyBody; b: SkyBody; kind: AspectKind; orb: number }[] {
  const out: { a: SkyBody; b: SkyBody; kind: AspectKind; orb: number }[] = []
  for (let i = 0; i < WHEEL_BODIES.length; i++) {
    for (let j = i + 1; j < WHEEL_BODIES.length; j++) {
      const a = WHEEL_BODIES[i].key
      const b = WHEEL_BODIES[j].key
      const d = sep(lon[a], lon[b])
      for (const asp of ASPECTS) {
        if (asp.angle && Math.abs(d - asp.angle) <= asp.orb) {
          out.push({ a, b, kind: asp.kind, orb: Math.round(Math.abs(d - asp.angle) * 10) / 10 })
          break
        }
      }
    }
  }
  return out.sort((x, y) => x.orb - y.orb)
}

/**
 * Display longitudes pulled apart so no two glyphs sit closer than `minSep` degrees. Bodies closer than that form a
 * cluster, laid out evenly around the cluster's middle; repeat until no cluster touches the next. (The old version
 * nudged neighbours pairwise without re-sorting, so a crowded stretch could leave two glyphs stacked: Emily's
 * Moon sat under Pluto, owner 2026-12-14 "something is missing".)
 */
function spread(lon: Record<SkyBody, number>, minSep: number): Record<string, number> {
  const bodies = WHEEL_BODIES.map((b) => ({ key: b.key, at: norm(lon[b.key]) })).sort((a, b) => a.at - b.at)
  // Open the circle at the widest gap, so a cluster never straddles the seam.
  let widest = 0
  let gapAt = 0
  for (let i = 0; i < bodies.length; i++) {
    const g = norm(bodies[(i + 1) % bodies.length].at - bodies[i].at)
    if (g > widest) [widest, gapAt] = [g, (i + 1) % bodies.length]
  }
  const base = bodies[gapAt].at
  const line = [...bodies.slice(gapAt), ...bodies.slice(0, gapAt)].map((b) => ({ key: b.key, at: norm(b.at - base) }))
  let groups = line.map((b) => ({ keys: [b.key], mean: b.at }))
  const width = (g: { keys: string[] }) => (g.keys.length - 1) * minSep
  for (let pass = 0; pass < 50; pass++) {
    let merged = false
    const next: typeof groups = []
    for (const g of groups) {
      const last = next[next.length - 1]
      if (last && g.mean - width(g) / 2 - (last.mean + width(last) / 2) < minSep) {
        const n = last.keys.length + g.keys.length
        last.mean = (last.mean * last.keys.length + g.mean * g.keys.length) / n
        last.keys.push(...g.keys)
        merged = true
      } else next.push({ keys: [...g.keys], mean: g.mean })
    }
    groups = next
    if (!merged) break
  }
  const out: Record<string, number> = {}
  for (const g of groups) g.keys.forEach((k, i) => (out[k] = norm(base + g.mean - width(g) / 2 + i * minSep)))
  return out
}

export function wheelArt(sky: BirthSky, size = 600): WheelArt {
  const lon = sky.personality
  const timed = !!sky.angles
  // Without a birth time there is no Rising: 0 degrees Aries sits on the left, as most charts do.
  const asc = sky.angles?.asc ?? 0
  const c = size / 2
  const outer = c - 58
  const signInner = outer - 34
  const planetR = signInner - 42
  const degreeR = planetR - 24
  const aspect = degreeR - 26
  // The house numbers get their own band, so aspect lines never run through them.
  const house = aspect - 22
  const pt = (l: number, r: number): [number, number] => {
    const a = ((180 + (l - asc)) * Math.PI) / 180
    return [c + r * Math.cos(a), c - r * Math.sin(a)]
  }
  const line = (l: number, ra: number, rb: number): [number, number, number, number] => {
    const [x1, y1] = pt(l, ra)
    const [x2, y2] = pt(l, rb)
    return [r1(x1), r1(y1), r1(x2), r1(y2)]
  }

  const signs = SIGN_NAMES.map((name, i) => {
    const steps = 24
    const outerPts = Array.from({ length: steps + 1 }, (_, t) => pt(i * 30 + (30 * t) / steps, outer))
    const innerPts = Array.from({ length: steps + 1 }, (_, t) => pt(i * 30 + 30 - (30 * t) / steps, signInner))
    const path = 'M' + [...outerPts, ...innerPts].map(([x, y]) => `${r1(x)},${r1(y)}`).join(' L') + 'Z'
    const [x, y] = pt(i * 30 + 15, (outer + signInner) / 2)
    return { index: i, name, glyph: SIGN_GLYPHS[i], element: ELEMENTS[i % 4], path, x: r1(x), y: r1(y) }
  })

  const ticks = Array.from({ length: 36 }, (_, i) => i * 10).filter((d) => d % 30 !== 0).map((d) => line(d, signInner, signInner - 7))

  const first = Math.floor(norm(asc) / 30)
  const houses = timed
    ? SIGN_NAMES.map((_, i) => {
        const [x, y] = pt(i * 30 + 15, (aspect + house) / 2)
        return { n: ((i - first + 12) % 12) + 1, x: r1(x), y: r1(y) }
      })
    : []

  const cusps = timed ? SIGN_NAMES.map((_, i) => line(i * 30, house, signInner)) : []

  const angleRows: WheelArt['angles'] = []
  if (sky.angles) {
    const { asc: a, mc } = sky.angles
    const rows: [WheelArt['angles'][number]['key'], number, string | null][] = [
      ['asc', a, 'Rising'],
      ['dsc', norm(a + 180), null],
      ['mc', mc, 'Midheaven'],
      ['ic', norm(mc + 180), null],
    ]
    for (const [key, l, label] of rows) {
      const [x, y] = pt(l, outer + 24)
      angleRows.push({ key, label, detail: label ? `${Math.floor(norm(l) % 30)}° ${SIGN_NAMES[Math.floor(norm(l) / 30)]}` : null, line: line(l, house, outer + 8), x: r1(x), y: r1(y) })
    }
  }

  const disp = spread(lon, 12)
  const planets: WheelPlanet[] = WHEEL_BODIES.map((b) => {
    const l = norm(lon[b.key])
    const [x, y] = pt(disp[b.key], planetR)
    const [degreeX, degreeY] = pt(disp[b.key], degreeR)
    const [lx1, ly1] = pt(l, signInner - 13)
    const [lx2, ly2] = pt(disp[b.key], planetR + 16)
    const [dotX, dotY] = pt(l, house - 3)
    return {
      key: b.key,
      glyph: b.glyph,
      name: b.name,
      work: b.work,
      atWork: BODY_AT_WORK[b.key],
      lon: l,
      sign: SIGN_NAMES[Math.floor(l / 30)],
      degree: Math.floor(l % 30),
      house: timed ? ((Math.floor(l / 30) - first + 12) % 12) + 1 : null,
      x: r1(x),
      y: r1(y),
      degreeX: r1(degreeX),
      degreeY: r1(degreeY),
      tick: line(l, signInner, signInner - 12),
      leader: [r1(lx1), r1(ly1), r1(lx2), r1(ly2)],
      dotX: r1(dotX),
      dotY: r1(dotY),
    }
  })
  const at = new Map(planets.map((p) => [p.key, p]))
  const aspects: WheelAspect[] = wheelAspects(lon).map((a) => {
    const pa = at.get(a.a)!
    const pb = at.get(a.b)!
    return { ...a, word: ASPECT_WORDS[a.kind], tight: a.orb <= TIGHT_ORB, x1: pa.dotX, y1: pa.dotY, x2: pb.dotX, y2: pb.dotY }
  })

  return { size, cx: c, rings: { outer, signInner, aspect, house }, signs, ticks, houses, cusps, angles: angleRows, planets, aspects, timed, text: WHEEL_TEXT }
}

// ── The bodygraph ──

type Pt = readonly [number, number]
const BODYGRAPH_SIZE = { width: 400, height: 560 } as const

/** Each center's corners on an even grid (the standard layout, wide and short). */
const CENTER_SHAPES: Record<CenterId, Pt[]> = {
  Head: [[200, 6], [252, 80], [148, 80]],
  Ajna: [[150, 102], [250, 102], [200, 170]],
  Throat: [[156, 190], [244, 190], [244, 258], [156, 258]],
  G: [[200, 278], [242, 320], [200, 362], [158, 320]],
  Heart: [[286, 290], [314, 340], [258, 340]],
  Spleen: [[40, 340], [40, 440], [116, 390]],
  SolarPlexus: [[360, 340], [360, 440], [284, 390]],
  Sacral: [[156, 382], [244, 382], [244, 450], [156, 450]],
  Root: [[156, 476], [244, 476], [244, 544], [156, 544]],
}

/** Plain names a non-expert can read, and where each label sits. */
const CENTER_NAMES: Record<CenterId, string> = {
  Head: 'Head', Ajna: 'Mind', Throat: 'Throat', G: 'Self', Heart: 'Will', Spleen: 'Instinct', SolarPlexus: 'Emotions', Sacral: 'Sacral', Root: 'Root',
}
/** What a defined or open center means for how someone works, in plain words. */
export const CENTER_AT_WORK: Record<CenterId, { defined: string; open: string }> = {
  Head: { defined: 'Steady pressure to work on certain questions.', open: 'Picks up other people\'s questions. Help them drop the ones that are not theirs.' },
  Ajna: { defined: 'A fixed, reliable way of thinking things through.', open: 'Can see many sides. Give them room to change their mind.' },
  Throat: { defined: 'A consistent voice. Speaks and acts in a recognizable way.', open: 'Their voice changes with the room. Invite them to speak, do not push.' },
  G: { defined: 'A steady sense of who they are and where they are headed.', open: 'Place matters a lot. The right room and people help them find direction.' },
  Heart: { defined: 'Reliable willpower. Can make and keep promises.', open: 'Nothing to prove. Do not lean on them to push through by will alone.' },
  Spleen: { defined: 'Steady gut instinct in the moment.', open: 'Takes on how others feel physically. Watch for holding on too long.' },
  SolarPlexus: { defined: 'Rides an emotional wave. Clarity comes over time, not in the moment.', open: 'Feels the room\'s mood strongly. Keep hard talks calm.' },
  Sacral: { defined: 'Steady work energy, when the work is right for them.', open: 'Energy comes in bursts. Watch for overwork and plan for rest.' },
  Root: { defined: 'Steady drive under pressure.', open: 'Feels deadline pressure hard. Clear timelines help.' },
}

const LABELS: Record<CenterId, [number, number, 'start' | 'middle' | 'end']> = {
  Head: [122, 50, 'end'], Ajna: [122, 122, 'end'], Throat: [200, 227, 'middle'], G: [138, 284, 'end'], Heart: [322, 300, 'start'],
  Spleen: [40, 458, 'start'], SolarPlexus: [360, 458, 'end'], Sacral: [200, 419, 'middle'], Root: [200, 538, 'middle'],
}

const lerp = (p: Pt, q: Pt, t: number): Pt => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]
const centroid = (id: CenterId): Pt => {
  const s = CENTER_SHAPES[id]
  return [s.reduce((n, p) => n + p[0], 0) / s.length, s.reduce((n, p) => n + p[1], 0) / s.length]
}
const toward = (p: Pt, id: CenterId, d: number): Pt => {
  const c = centroid(id)
  const L = Math.hypot(c[0] - p[0], c[1] - p[1]) || 1
  return [p[0] + ((c[0] - p[0]) * d) / L, p[1] + ((c[1] - p[1]) * d) / L]
}

/** The unit step from an edge straight into its center (perpendicular to the edge). */
const inward = (id: CenterId, i: number, j: number): Pt => {
  const s = CENTER_SHAPES[id]
  const [dx, dy] = [s[j][0] - s[i][0], s[j][1] - s[i][1]]
  const L = Math.hypot(dx, dy) || 1
  let n: Pt = [-dy / L, dx / L]
  const c = centroid(id)
  const mid = lerp(s[i], s[j], 0.5)
  if ((c[0] - mid[0]) * n[0] + (c[1] - mid[1]) * n[1] < 0) n = [-n[0], -n[1]]
  return n
}
/** Each edge gate's label direction (straight in from its edge), so numbers never bunch toward the middle. */
const LABEL_DIR = new Map<number, Pt>()

/** Gates along one edge of a center, in the standard order, spread between t=a and t=b. */
function edge(id: CenterId, i: number, j: number, gates: number[], a = 0.2, b = 0.8): [number, Pt][] {
  const s = CENTER_SHAPES[id]
  const n = inward(id, i, j)
  return gates.map((g, k) => {
    const t = gates.length > 1 ? a + ((b - a) * k) / (gates.length - 1) : (a + b) / 2
    // Triangles on the sides stay pointed at their middle: an edge-normal would push labels out of the narrow tips.
    if (!['Spleen', 'SolarPlexus', 'Heart'].includes(id)) LABEL_DIR.set(g, n)
    const p = lerp(s[i], s[j], t)
    return [g, [p[0] + n[0] * 3, p[1] + n[1] * 3]]
  })
}

/** Where every one of the 64 gates sits: the standard places, on this grid. */
export const GATE_SPOTS: ReadonlyMap<number, { center: CenterId; at: Pt }> = (() => {
  const spots: [CenterId, [number, Pt][]][] = [
    ['Head', edge('Head', 2, 1, [64, 61, 63], 0.22, 0.78)],
    ['Ajna', [...edge('Ajna', 0, 1, [47, 24, 4], 0.22, 0.78), ...edge('Ajna', 0, 2, [17], 0.55, 0.55), ...edge('Ajna', 1, 2, [11], 0.55, 0.55), [43, toward(CENTER_SHAPES.Ajna[2], 'Ajna', 6)]]],
    ['Throat', [...edge('Throat', 0, 1, [62, 23, 56], 0.22, 0.78), ...edge('Throat', 0, 3, [16, 20], 0.3, 0.72), ...edge('Throat', 1, 2, [35, 12, 45], 0.22, 0.78), ...edge('Throat', 3, 2, [31, 8, 33], 0.22, 0.78)]],
    ['G', [
      [1, toward(CENTER_SHAPES.G[0], 'G', 5)], [25, toward(CENTER_SHAPES.G[1], 'G', 5)], [2, toward(CENTER_SHAPES.G[2], 'G', 5)], [10, toward(CENTER_SHAPES.G[3], 'G', 5)],
      ...edge('G', 3, 0, [7], 0.5, 0.5), ...edge('G', 0, 1, [13], 0.5, 0.5), ...edge('G', 3, 2, [15], 0.5, 0.5), ...edge('G', 2, 1, [46], 0.5, 0.5),
    ]],
    ['Heart', [...edge('Heart', 0, 2, [21, 51], 0.3, 0.62), ...edge('Heart', 2, 1, [26, 40], 0.25, 0.75)]],
    ['Spleen', [...edge('Spleen', 0, 2, [48, 57, 44, 50], 0.14, 0.68), ...edge('Spleen', 2, 1, [32, 28, 18], 0.32, 0.86)]],
    ['SolarPlexus', [...edge('SolarPlexus', 0, 2, [36, 22, 37, 6], 0.14, 0.68), ...edge('SolarPlexus', 2, 1, [49, 55, 30], 0.32, 0.86)]],
    ['Sacral', [...edge('Sacral', 0, 1, [5, 14, 29], 0.22, 0.78), ...edge('Sacral', 0, 3, [34, 27], 0.3, 0.72), ...edge('Sacral', 1, 2, [59], 0.5, 0.5), ...edge('Sacral', 3, 2, [42, 3, 9], 0.22, 0.78)]],
    ['Root', [...edge('Root', 0, 1, [53, 60, 52], 0.2, 0.8), ...edge('Root', 0, 3, [54, 38, 58], 0.2, 0.8), ...edge('Root', 1, 2, [19, 39, 41], 0.2, 0.8)]],
  ]
  const out = new Map<number, { center: CenterId; at: Pt }>()
  for (const [center, list] of spots) for (const [g, at] of list) out.set(g, { center, at })
  return out
})()

/** Which side switched a gate on: Personality (conscious), Design (body), or both. */
export type GateSide = 'personality' | 'design' | 'both'

function roundedPath(pts: Pt[], r: number): string {
  let d = ''
  for (let i = 0; i < pts.length; i++) {
    const p0 = pts[(i - 1 + pts.length) % pts.length]
    const p1 = pts[i]
    const p2 = pts[(i + 1) % pts.length]
    const mv = (a: Pt, b: Pt): Pt => {
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
      return [a[0] + ((b[0] - a[0]) * r) / L, a[1] + ((b[1] - a[1]) * r) / L]
    }
    const a = mv(p1, p0)
    const b = mv(p1, p2)
    d += `${i === 0 ? 'M' : 'L'}${r1(a[0])},${r1(a[1])} Q${p1[0]},${p1[1]} ${r1(b[0])},${r1(b[1])} `
  }
  return d + 'Z'
}

export type BodygraphArt = {
  width: number
  height: number
  centers: { id: CenterId; name: string; defined: boolean; meaning: string; path: string; label: { x: number; y: number; anchor: 'start' | 'middle' | 'end' } }[]
  /** Every channel as a faint rail. */
  rails: [number, number, number, number][]
  /** Colored strokes: whole halves of defined channels, short stubs for single gates. */
  strokes: { side: GateSide; width: number; line: [number, number, number, number] }[]
  /** Active gates: a dot on the edge and the number just inside the center. */
  gates: { gate: number; side: GateSide; center: CenterId; x: number; y: number; tx: number; ty: number }[]
  /** Unused gate spots, drawn as tiny dots. */
  quiet: [number, number][]
  /** Text sizes, in the drawing's own units. */
  text: typeof BODYGRAPH_TEXT
}
const BODYGRAPH_TEXT = { label: 9, gate: 9.5 } as const

function gateSides(hd: HumanDesignChart): Map<number, GateSide> {
  const out = new Map<number, GateSide>()
  for (const a of hd.activations) {
    const prev = out.get(a.gate)
    out.set(a.gate, prev && prev !== a.side ? 'both' : a.side)
  }
  return out
}

export function bodygraphArt(hd: HumanDesignChart): BodygraphArt {
  const sides = gateSides(hd)
  const defined = new Set(hd.definedCenters)
  const definedChannels = new Set(hd.channels)
  const at = (g: number) => GATE_SPOTS.get(g)!.at
  const seg = (a: Pt, b: Pt): [number, number, number, number] => [r1(a[0]), r1(a[1]), r1(b[0]), r1(b[1])]

  const rails = CHANNELS.map(([a, b]) => seg(at(a), at(b)))
  const strokes: BodygraphArt['strokes'] = []
  for (const [a, b] of CHANNELS) {
    const pa = at(a)
    const pb = at(b)
    const key = `${Math.min(a, b)}-${Math.max(a, b)}`
    const L = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]) || 1
    for (const [g, from, to] of [[a, pa, pb], [b, pb, pa]] as [number, Pt, Pt][]) {
      const side = sides.get(g)
      if (!side) continue
      if (definedChannels.has(key)) strokes.push({ side, width: 6, line: seg(from, lerp(from, to, 0.5)) })
      else strokes.push({ side, width: 4.5, line: seg(from, lerp(from, to, Math.min(20 / L, 0.4))) })
    }
  }
  const gates: BodygraphArt['gates'] = []
  const quiet: [number, number][] = []
  for (const [gate, { center, at: p }] of GATE_SPOTS) {
    const side = sides.get(gate)
    if (!side) {
      quiet.push([r1(p[0]), r1(p[1])])
      continue
    }
    const dir = LABEL_DIR.get(gate)
    const t: Pt = dir ? [p[0] + dir[0] * 12, p[1] + dir[1] * 12] : toward(p, center, 11)
    gates.push({ gate, side, center, x: r1(p[0]), y: r1(p[1]), tx: r1(t[0]), ty: r1(t[1]) })
  }
  const centers = (Object.keys(CENTER_SHAPES) as CenterId[]).map((id) => {
    const [x, y, anchor] = LABELS[id]
    return { id, name: CENTER_NAMES[id], defined: defined.has(id), meaning: CENTER_AT_WORK[id][defined.has(id) ? 'defined' : 'open'], path: roundedPath(CENTER_SHAPES[id], 6), label: { x, y, anchor } }
  })
  return { ...BODYGRAPH_SIZE, centers, rails, strokes, gates, quiet, text: BODYGRAPH_TEXT }
}
