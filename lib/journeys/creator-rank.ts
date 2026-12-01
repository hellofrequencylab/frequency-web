// WHO RISES TO THE TOP OF THE JOURNEY LIBRARY (owner 2026-12-01, "open source" remixing).
//
// The library is a commons: members share Journeys, others remix them, and the creators whose work
// people actually use and build on rise. A Journey's score blends four signals, heaviest first:
//   remix        another member published a remix of it (being built on is the open source signal)
//   finish       someone finished it (the honest signal that it works)
//   adopt        someone started it
//   remixAdopt   someone started a remix of it (the original creator shares in the remix's reach)
// A creator's score is the sum over their public Journeys. Self-remixes never count: the store
// drops a remix whose author is the original's author before it reaches here.
// Pure, so the weights are tested and the store only gathers counts.

export interface JourneySignals {
  planId: string
  authorId: string | null
  adopts: number
  finishes: number
  /** Published remixes by OTHER members. */
  remixes: number
  /** Adopts of those remixes. */
  remixAdopts: number
}

export const RANK_WEIGHTS = { remix: 5, finish: 3, adopt: 1, remixAdopt: 1 } as const

export function journeyScore(s: JourneySignals): number {
  return (
    s.remixes * RANK_WEIGHTS.remix +
    s.finishes * RANK_WEIGHTS.finish +
    s.adopts * RANK_WEIGHTS.adopt +
    s.remixAdopts * RANK_WEIGHTS.remixAdopt
  )
}

export interface CreatorRank {
  authorId: string
  score: number
  journeys: number
  remixes: number
  finishes: number
}

/** Creators by summed score, highest first; ties go to more Journeys, then the earlier author in
 *  the input (stable). Creators with no score yet are left out, so the row never crowns zeros. */
export function rankCreators(signals: readonly JourneySignals[], limit = 6): CreatorRank[] {
  const by = new Map<string, CreatorRank & { order: number }>()
  signals.forEach((s, i) => {
    if (!s.authorId) return
    const row = by.get(s.authorId) ?? { authorId: s.authorId, score: 0, journeys: 0, remixes: 0, finishes: 0, order: i }
    row.score += journeyScore(s)
    row.journeys += 1
    row.remixes += s.remixes
    row.finishes += s.finishes
    by.set(s.authorId, row)
  })
  return [...by.values()]
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || b.journeys - a.journeys || a.order - b.order)
    .slice(0, limit)
    .map(({ order: _order, ...r }) => r)
}

/** The library order: highest-scoring Journey first, the incoming order (most adopted, newest)
 *  breaking ties, so a library with no signals yet reads exactly as it did. */
export function sortByScore<T extends { id: string }>(plans: readonly T[], signals: readonly JourneySignals[]): T[] {
  const score = new Map(signals.map((s) => [s.planId, journeyScore(s)]))
  return plans
    .map((p, i) => ({ p, i, s: score.get(p.id) ?? 0 }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.p)
}
