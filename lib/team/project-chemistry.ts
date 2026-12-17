// TEAM CHEMISTRY ON A PROJECT, the pure half (owner 2026-12-17, Birth Chart Resonance plan step T1: "Team
// first", make the Team section act on charts inside the work). A project page shows, for platform staff only:
//   · who on the project is a teammate, each with the first "how to ask them" line from their chart
//     (lib/team/support.ts supportGuide, Human Design type and authority first, Mercury when there is no time),
//   · the project's own wiring (lib/team/dashboard.ts teamWiring over just these people): its element mix, its
//     Human Design types and what is missing,
//   · the strongest and the most stretching pair already on it,
//   · the best partners to bring in: teammates not on it, ranked by their work chemistry with the people who are
//     (teamChemistry, never Venus or Mars), then by how light their load is.
// Suggestions only: nothing here assigns, removes or ranks a person for a seat. No IO, safe anywhere.

import { supportGuide } from './support'
import { teamWiring } from './dashboard'
import { matchScore, teamChemistry, teamPersonHref, teamPairHref, type TeamAstro, type TeamBoard, type TeamCard } from './team-core'

/** How many partners to suggest. */
const PARTNERS = 2
/** Open to-dos plus active projects past which a teammate counts as full this week (matches the board's heavy line). */
const FULL_LOAD = 15
/** Below this a pair is a growth pair (personalityMatch's band edge). */
const STRETCH = 0.52

type ProjectPerson = { id: string; name: string; avatarUrl: string | null; href: string; ask: string | null; askFrom: string | null; reading: string | null }
type ProjectPair = { aName: string; bName: string; score: number; line: string; href: string }
type Partner = { id: string; name: string; avatarUrl: string | null; href: string; score: number; line: string; load: number }

export type ProjectChemistry = {
  people: ProjectPerson[]
  /** Lines about the project's mix: what it has plenty of, what it is light on, which types are missing. */
  wiring: string[]
  types: { type: string; names: string[] }[]
  best: ProjectPair | null
  stretch: ProjectPair | null
  partners: Partner[]
  /** Every charted teammate's first how-to-ask line, by id, so the to-do box can show it the moment a name is typed. */
  asks: Record<string, string>
}

const first = (name: string) => name.split(/\s+/)[0]
const load = (c: TeamCard) => c.todos.open + c.projects.open

function askOf(astro: TeamAstro | undefined): { ask: string | null; askFrom: string | null } {
  const ask = supportGuide(astro?.sky ?? null)?.find((s) => s.key === 'ask')
  return { ask: ask?.lines[0] ?? null, askFrom: ask?.from[0] ?? null }
}

/**
 * The chemistry panel for one project. `onProject` is every profile id on it (the owner and whoever holds a
 * to-do). Null when nobody on the project is on the Team, so the page draws nothing for a project the team is
 * not on.
 */
type ChemistryOptions = {
  /** Where a person's name links (default: their Team profile). */
  personHref?: (id: string) => string
  /** Where a pair links (default: the Team Work match page). */
  pairHref?: (a: string, b: string) => string
  /** Say who has room or a full plate (default true). Off where loads are not known (a Space's people, S1). */
  showLoad?: boolean
}

export function projectChemistry(
  board: Pick<TeamBoard, 'cards'>,
  astro: ReadonlyMap<string, TeamAstro>,
  onProject: readonly (string | null)[],
  opts: ChemistryOptions = {},
): ProjectChemistry | null {
  const personHref = opts.personHref ?? teamPersonHref
  const pairHref = opts.pairHref ?? teamPairHref
  const showLoad = opts.showLoad ?? true
  const ids = new Set(onProject.filter((id): id is string => !!id))
  const here = board.cards.filter((c) => ids.has(c.id))
  if (here.length === 0) return null

  const people = here.map((c) => ({
    id: c.id,
    name: c.name,
    avatarUrl: c.avatarUrl,
    href: personHref(c.id),
    ...askOf(astro.get(c.id)),
    reading: [c.humanDesign, c.astro].filter(Boolean).join(' · ') || null,
  }))

  const wired = teamWiring(here, astro)
  const wiring = wired.charted >= 2 ? wired.lines.map((l) => l.replace(/^The team /, 'This project ')) : []

  const pairs: ProjectPair[] = []
  for (let i = 0; i < here.length; i++) {
    for (let j = i + 1; j < here.length; j++) {
      const m = teamChemistry(astro.get(here[i].id) ?? null, astro.get(here[j].id) ?? null)
      if (!m) continue
      // A stretching pair reads its first thing to watch; any other pair reads what clicks.
      const line = m.score < STRETCH && m.watch[0] ? m.watch[0] : m.reason
      pairs.push({ aName: first(here[i].name), bName: first(here[j].name), score: m.score, line, href: pairHref(here[i].id, here[j].id) })
    }
  }
  pairs.sort((x, y) => y.score - x.score)
  const best = pairs[0] ?? null
  const stretch = pairs.length > 1 && pairs[pairs.length - 1].score < STRETCH ? pairs[pairs.length - 1] : null

  const partners: Partner[] = board.cards
    .filter((c) => !ids.has(c.id) && astro.get(c.id))
    .flatMap((c) => {
      const fits = here.flatMap((h) => {
        const m = teamChemistry(astro.get(c.id) ?? null, astro.get(h.id) ?? null)
        return m ? [{ with: first(h.name), score: m.score, reason: m.reason }] : []
      })
      if (fits.length === 0) return []
      const score = fits.reduce((n, f) => n + f.score, 0) / fits.length
      const top = [...fits].sort((x, y) => y.score - x.score)[0]
      const busy = load(c)
      const room = !showLoad ? '' : busy >= FULL_LOAD ? ` ${first(c.name)} is carrying a lot right now (${busy} open).` : busy === 0 ? ` ${first(c.name)} has room.` : ''
      return [{ id: c.id, name: c.name, avatarUrl: c.avatarUrl, href: personHref(c.id), score, line: `With ${top.with}: ${top.reason.charAt(0).toLowerCase()}${top.reason.slice(1)}.${room}`, load: busy }]
    })
    // Chemistry first, then the lighter load; a full plate drops a teammate behind anyone with room.
    .sort((x, y) => Number(x.load >= FULL_LOAD) - Number(y.load >= FULL_LOAD) || y.score - x.score || x.load - y.load)
    .slice(0, PARTNERS)

  const asks: Record<string, string> = {}
  for (const c of board.cards) {
    const a = askOf(astro.get(c.id)).ask
    if (a) asks[c.id] = a
  }

  return { asks, people, wiring, types: wired.types.map((t) => ({ type: t.type, names: t.names })), best, stretch, partners }
}

/** "74 of 100" for a pair or a partner. */
export const chemistryOutOf = (score: number) => `${matchScore(score)} of 100`
