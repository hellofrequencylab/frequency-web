// THE TEAM DASHBOARD, the pure half (owner 2026-12-14: "a team / HR dashboard that values Astrology and Human
// Design just as much as any business tool"; "better team matching connections"; "Build it all out").
// Three reads over the board: the connection map (everyone on a ring, a line per charted pair, thicker and
// greener for a better fit), how the team is wired (Human Design types and the element mix), and who needs
// support this week (birthdays, overdue work, heavy loads, missing charts, no account yet).
// Pure: no React, no Supabase, no clock (callers pass `today`).

import { humanDesignFromSky } from '@/lib/astrology/human-design'
import { signFromLongitude } from '@/lib/astrology/chart-data'
import { SIGN_INFO } from '@/lib/astrology/signs'
import type { TeamAstro, TeamBoard, TeamCard } from './team-core'
import { daysToBirthday } from './support'

type Element = 'fire' | 'earth' | 'air' | 'water'
const r1 = (n: number) => Math.round(n * 10) / 10

// ── The connection map ──

type MapNode = { id: string; name: string; avatarUrl: string | null; x: number; y: number; labelX: number; labelY: number; anchor: 'start' | 'middle' | 'end' }
type MapEdge = { a: string; b: string; aName: string; bName: string; score: number; band: TeamBoard['pairs'][number]['band']; width: number; x1: number; y1: number; x2: number; y2: number }
export type ConnectionMap = { size: number; nodes: MapNode[]; edges: MapEdge[]; text: typeof MAP_TEXT }
const MAP_TEXT = { initials: 14, name: 13 } as const

/** Everyone on a ring, first person at the top, clockwise; one line per charted pair, weakest drawn first. */
export function connectionMap(cards: readonly TeamCard[], pairs: TeamBoard['pairs'], size = 440): ConnectionMap {
  const c = size / 2
  const R = cards.length <= 1 ? 0 : c - 70
  const nodes: MapNode[] = cards.map((card, i) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / Math.max(cards.length, 1)
    const x = c + R * Math.cos(a)
    const y = c + R * Math.sin(a)
    const lx = c + (R + 40) * Math.cos(a)
    const ly = c + (R + 40) * Math.sin(a)
    const cos = Math.cos(a)
    return {
      id: card.id,
      name: card.name.split(' ')[0],
      avatarUrl: card.avatarUrl,
      x: r1(x),
      y: r1(y),
      labelX: r1(Math.abs(cos) < 0.3 ? x : lx),
      labelY: r1(Math.abs(cos) < 0.3 ? (Math.sin(a) < 0 ? y - 34 : y + 44) : ly + 4),
      anchor: Math.abs(cos) < 0.3 ? 'middle' : cos > 0 ? 'start' : 'end',
    }
  })
  const at = new Map(nodes.map((n) => [n.id, n]))
  const edges: MapEdge[] = pairs
    .filter((p) => at.has(p.a) && at.has(p.b))
    .map((p) => {
      const a = at.get(p.a)!
      const b = at.get(p.b)!
      return { a: p.a, b: p.b, aName: p.aName, bName: p.bName, score: p.score, band: p.band, width: r1(1.5 + p.score * 5), x1: a.x, y1: a.y, x2: b.x, y2: b.y }
    })
    .sort((x, y) => x.score - y.score)
  return { size, nodes, edges, text: MAP_TEXT }
}

// ── How the team is wired ──

const ELEMENT_WORDS: Record<Element, { plenty: string; light: string }> = {
  fire: { plenty: 'plenty of spark and courage to start things', light: 'light on spark: someone has to push to start' },
  earth: { plenty: 'plenty of follow-through and practical sense', light: 'light on follow-through: write things down and check in' },
  air: { plenty: 'plenty of ideas, talk and connection', light: 'light on talk: say the plan out loud more often' },
  water: { plenty: 'plenty of care and reading the room', light: 'light on feelings: ask how people are, on purpose' },
}
const TYPE_ROLE: Record<string, string> = {
  Generator: 'steady builders',
  'Manifesting Generator': 'fast multi-taskers',
  Projector: 'guides who see the whole',
  Manifestor: 'initiators',
  Reflector: 'mirrors of the team',
}
const PERSONAL = ['sun', 'moon', 'mercury'] as const

type TeamWiring = {
  charted: number
  types: { type: string; role: string; names: string[] }[]
  elements: { element: Element; count: number; share: number }[]
  lines: string[]
}

export function teamWiring(cards: readonly TeamCard[], astro: ReadonlyMap<string, TeamAstro>): TeamWiring {
  const types = new Map<string, string[]>()
  const counts: Record<Element, number> = { fire: 0, earth: 0, air: 0, water: 0 }
  let charted = 0
  for (const card of cards) {
    const a = astro.get(card.id)
    if (!a?.sky) continue
    charted++
    const hd = a.sky.precision === 'timed' ? humanDesignFromSky(a.sky) : null
    if (hd) types.set(hd.type, [...(types.get(hd.type) ?? []), card.name.split(' ')[0]])
    for (const b of PERSONAL) {
      if (b === 'moon' && a.sky.precision !== 'timed') continue
      counts[SIGN_INFO[signFromLongitude(a.sky.personality[b])].element as Element] += b === 'sun' ? 2 : 1
    }
  }
  const total = Object.values(counts).reduce((n, v) => n + v, 0)
  const elements = (Object.keys(counts) as Element[]).map((element) => ({ element, count: counts[element], share: total ? r1(counts[element] / total) : 0 }))
  const lines: string[] = []
  if (total > 0) {
    const sorted = [...elements].sort((x, y) => y.count - x.count)
    lines.push(`The team has ${ELEMENT_WORDS[sorted[0].element].plenty}.`)
    const low = sorted[sorted.length - 1]
    if (low.count < sorted[0].count) lines.push(`It is ${ELEMENT_WORDS[low.element].light}.`)
  }
  if (types.size > 0) {
    const has = (t: string) => types.has(t)
    if (!has('Generator') && !has('Manifesting Generator')) lines.push('No Generators yet, so steady day-to-day energy is scarce. Guard everyone\'s hours.')
    if (!has('Projector')) lines.push('No Projectors yet, so nobody is wired to guide the whole. Step back and review together.')
    if (!has('Manifestor')) lines.push('No Manifestors yet, so starting new things takes a deliberate push.')
  }
  return {
    charted,
    types: [...types.entries()].map(([type, names]) => ({ type, role: TYPE_ROLE[type] ?? '', names })).sort((x, y) => y.names.length - x.names.length || x.type.localeCompare(y.type)),
    elements,
    lines,
  }
}

// ── Support this week ──

type SupportItem = { id: string; name: string; kind: 'birthday' | 'overdue' | 'load' | 'chart' | 'account'; text: string }
const HEAVY = 15

export function supportThisWeek(cards: readonly TeamCard[], astro: ReadonlyMap<string, TeamAstro>, today: string): SupportItem[] {
  const out: SupportItem[] = []
  for (const card of cards) {
    const first = card.name.split(' ')[0]
    const a = astro.get(card.id)
    const days = daysToBirthday(a?.birthDate ?? null, today)
    if (days !== null && days <= 14) out.push({ id: card.id, name: card.name, kind: 'birthday', text: days === 0 ? `It is ${first}'s birthday today.` : `${first}'s birthday is in ${days} day${days === 1 ? '' : 's'}.` })
    if (card.todos.overdue > 0) out.push({ id: card.id, name: card.name, kind: 'overdue', text: `${first} has ${card.todos.overdue} overdue to-do${card.todos.overdue === 1 ? '' : 's'}. Offer to take one, or move the date.` })
    if (card.todos.open >= HEAVY) {
      const hd = a?.sky?.precision === 'timed' ? humanDesignFromSky(a.sky) : null
      const note = hd && (hd.type === 'Projector' || hd.type === 'Reflector' || hd.openCenters.includes('Sacral')) ? ' Their chart says steady grinding drains them, so trim the list.' : ''
      out.push({ id: card.id, name: card.name, kind: 'load', text: `${first} carries ${card.todos.open} open to-dos.${note}` })
    }
    if (card.pending) out.push({ id: card.id, name: card.name, kind: 'account', text: `${first} has no account yet, so they cannot see the team.` })
    else if (!a?.sky) out.push({ id: card.id, name: card.name, kind: 'chart', text: `${first} has no birth time on file. Their full chart and support guide need it.` })
  }
  const order = { birthday: 0, overdue: 1, load: 2, chart: 3, account: 4 }
  return out.sort((x, y) => order[x.kind] - order[y.kind])
}
